const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const mongoose = require('mongoose');
const cors = require('cors');
const crypto = require('crypto');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
});

app.use(cors());
app.use(express.json());

// ─── MongoDB ──────────────────────────────────────────────────────────────────
const MONGO_URI = 'mongodb+srv://naya:naya@naya.fk9em5f.mongodb.net/?appName=naya';

mongoose.connect(MONGO_URI).then(() => console.log('✅ MongoDB connected'));

const DeviceSchema = new mongoose.Schema({
  laptopId: { type: String, unique: true },
  name: String,
  secretToken: String,      // laptop proves identity with this
  locked: { type: Boolean, default: true },
  registeredAt: { type: Date, default: Date.now }
});

const FingerprintSchema = new mongoose.Schema({
  laptopId: String,
  label: String,            // e.g. "Right Thumb"
  credentialId: String,     // WebAuthn credential ID (base64url)
  publicKey: String,        // stored public key
  registeredAt: { type: Date, default: Date.now }
});

const Device  = mongoose.model('Device', DeviceSchema);
const Fingerprint = mongoose.model('Fingerprint', FingerprintSchema);

// ─── Track connected laptops (socket map) ─────────────────────────────────────
const connectedLaptops = {};   // laptopId → socket.id

// ─── REST API ─────────────────────────────────────────────────────────────────

// 1. Register a new laptop
app.post('/api/laptop/register', async (req, res) => {
  const { name } = req.body;
  const laptopId    = crypto.randomUUID();
  const secretToken = crypto.randomBytes(32).toString('hex');
  await Device.create({ laptopId, name, secretToken });
  res.json({ laptopId, secretToken, message: 'Laptop registered. Save these credentials!' });
});

// 2. Get laptop status
app.get('/api/laptop/:laptopId/status', async (req, res) => {
  const device = await Device.findOne({ laptopId: req.params.laptopId });
  if (!device) return res.status(404).json({ error: 'Laptop not found' });
  const online = !!connectedLaptops[req.params.laptopId];
  res.json({ locked: device.locked, online, name: device.name });
});

// 3. List fingerprints for a laptop
app.get('/api/laptop/:laptopId/fingerprints', async (req, res) => {
  const fps = await Fingerprint.find({ laptopId: req.params.laptopId });
  res.json(fps.map(f => ({ id: f._id, label: f.label, registeredAt: f.registeredAt })));
});

// 4. Register fingerprint (called from phone after WebAuthn registration)
app.post('/api/laptop/:laptopId/fingerprint', async (req, res) => {
  const { label, credentialId, publicKey } = req.body;
  await Fingerprint.create({ laptopId: req.params.laptopId, label, credentialId, publicKey });
  res.json({ message: 'Fingerprint registered' });
});

// 5. Delete fingerprint
app.delete('/api/fingerprint/:id', async (req, res) => {
  await Fingerprint.findByIdAndDelete(req.params.id);
  res.json({ message: 'Fingerprint deleted' });
});

// 6. UNLOCK — phone calls this after fingerprint verified
app.post('/api/laptop/:laptopId/unlock', async (req, res) => {
  const device = await Device.findOne({ laptopId: req.params.laptopId });
  if (!device) return res.status(404).json({ error: 'Laptop not found' });

  device.locked = false;
  await device.save();

  // Push event to laptop via WebSocket
  const socketId = connectedLaptops[req.params.laptopId];
  if (socketId) {
    io.to(socketId).emit('unlock');
    res.json({ message: 'Unlock signal sent to laptop' });
  } else {
    res.json({ message: 'Unlocked in DB but laptop is offline' });
  }
});

// 7. LOCK — phone or laptop can call this
app.post('/api/laptop/:laptopId/lock', async (req, res) => {
  const device = await Device.findOne({ laptopId: req.params.laptopId });
  if (!device) return res.status(404).json({ error: 'Laptop not found' });

  device.locked = true;
  await device.save();

  const socketId = connectedLaptops[req.params.laptopId];
  if (socketId) io.to(socketId).emit('lock');

  res.json({ message: 'Lock signal sent' });
});

// ─── WebSocket (laptop connects here) ─────────────────────────────────────────
io.on('connection', (socket) => {
  console.log('Socket connected:', socket.id);

  // Laptop authenticates itself
  socket.on('laptop:register', async ({ laptopId, secretToken }) => {
    const device = await Device.findOne({ laptopId, secretToken });
    if (!device) {
      socket.emit('auth:error', { message: 'Invalid credentials' });
      return;
    }
    connectedLaptops[laptopId] = socket.id;
    socket.laptopId = laptopId;
    socket.emit('auth:ok', { locked: device.locked });
    console.log(`✅ Laptop ${device.name} (${laptopId}) connected`);
  });

  socket.on('disconnect', () => {
    if (socket.laptopId) {
      delete connectedLaptops[socket.laptopId];
      console.log(`❌ Laptop ${socket.laptopId} disconnected`);
    }
  });
});

// ─── Start ────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));
