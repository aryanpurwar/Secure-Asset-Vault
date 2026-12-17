const express = require('express');
const multer = require('multer');
const cors = require('cors');
const crypto = require('crypto');
const mongoose = require('mongoose');
const path = require('path');
const fs = require('fs');
const User = require('./models/User');
const File = require('./models/File');
fs.mkdirSync(path.join(__dirname, 'uploads'), { recursive: true });
const app = express();
const PORT = process.env.PORT || 5000;

// MongoDB connection
mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/cipherfiles', {
  useNewUrlParser: true,
  useUnifiedTopology: true,
});
mongoose.connection.on('connected', () => console.log('✅ Connected to MongoDB'));
mongoose.connection.on('error', (err) => console.error('❌ MongoDB error:', err));

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static('uploads'));
app.use(cors());

// Ensure uploads directory exists
if (!fs.existsSync(path.join(__dirname, 'uploads'))) {
  fs.mkdirSync(path.join(__dirname, 'uploads'));
}

// Multer config
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, 'uploads'),
  filename: (req, file, cb) => cb(null, `${Date.now()}-${file.originalname}`),
});
const upload = multer({ storage });

// ─── Crypto helpers ───────────────────────────────────────────────────────────

function encryptFile(inputPath, outputPath, key) {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-ctr', key, iv);
  const input = fs.createReadStream(inputPath);
  const output = fs.createWriteStream(outputPath);
  return new Promise((resolve, reject) => {
    input.pipe(cipher).pipe(output)
      .on('finish', () => resolve(iv.toString('hex')))
      .on('error', reject);
  });
}

function decryptFile(inputPath, outputPath, key, iv) {
  const decipher = crypto.createDecipheriv('aes-256-ctr', key, Buffer.from(iv, 'hex'));
  const input = fs.createReadStream(inputPath);
  const output = fs.createWriteStream(outputPath);
  return new Promise((resolve, reject) => {
    input.pipe(decipher).pipe(output)
      .on('finish', resolve)
      .on('error', reject);
  });
}

// ─── Auth routes ──────────────────────────────────────────────────────────────

// Register
app.post('/register', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password)
    return res.status(400).json({ error: 'Username and password are required.' });
  try {
    const existing = await User.findOne({ username });
    if (existing) return res.status(409).json({ error: 'Username already taken.' });
    const user = new User({ username, password });
    await user.save();
    res.status(201).json({ message: 'User registered successfully.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error registering user.' });
  }
});

// Login
app.post('/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password)
    return res.status(400).json({ error: 'Username and password are required.' });
  try {
    const user = await User.findOne({ username });
    if (!user) return res.status(401).json({ error: 'Invalid credentials.' });
    const valid = await user.comparePassword(password);
    if (!valid) return res.status(401).json({ error: 'Invalid credentials.' });
    res.status(200).json({ message: 'Login successful.', userId: user._id, username: user.username });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error logging in.' });
  }
});

// ─── File routes ──────────────────────────────────────────────────────────────

// Upload & encrypt
app.post('/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded.' });
    const { userId } = req.body;
    if (!userId) return res.status(400).json({ error: 'userId is required.' });

    const secretKey = crypto.randomBytes(32).toString('hex');
    const encPath = path.join(__dirname, 'uploads', `enc-${req.file.filename}`);
    const iv = await encryptFile(req.file.path, encPath, Buffer.from(secretKey, 'hex'));
    fs.unlinkSync(req.file.path);

    const file = new File({
      userId,
      filename: `enc-${req.file.filename}`,
      originalName: req.file.originalname,
      iv,
      secretKey,
      size: req.file.size,
      mimetype: req.file.mimetype,
    });
    await file.save();

    res.status(200).json({
      message: 'File uploaded and encrypted successfully.',
      secretKey,
      iv,
      filename: file.filename,
      fileId: file._id,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error uploading file.' });
  }
});

// Download & decrypt
app.post('/download/:filename', async (req, res) => {
  try {
    const { filename } = req.params;
    const { secretKey, iv } = req.body;
    if (!filename || !secretKey || !iv)
      return res.status(400).json({ error: 'Missing required fields.' });

    const file = await File.findOne({ filename });
    if (!file) return res.status(404).json({ error: 'File not found.' });
    if (file.secretKey !== secretKey) return res.status(403).json({ error: 'Invalid secret key.' });

    const encPath = path.join(__dirname, 'uploads', filename);
    const decPath = path.join(__dirname, 'uploads', `dec-${filename}`);
    await decryptFile(encPath, decPath, Buffer.from(secretKey, 'hex'), iv);

    res.download(decPath, file.originalName, (err) => {
      if (fs.existsSync(decPath)) fs.unlinkSync(decPath);
      if (err) console.error('Download error:', err);
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// List files for a user
app.get('/files', async (req, res) => {
  const { userId } = req.query;
  if (!userId) return res.status(400).json({ error: 'userId is required.' });
  try {
    const files = await File.find({ userId }).sort({ createdAt: -1 });
    res.status(200).json(files);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error fetching files.' });
  }
});

// Verify secret key
app.post('/verify-key', async (req, res) => {
  const { secretKey } = req.body;
  try {
    const file = await File.findOne({ secretKey });
    if (!file) return res.status(404).json({ error: 'Invalid secret key or file not found.' });
    res.status(200).json({ fileId: file._id, filename: file.filename, originalName: file.originalName, iv: file.iv });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Delete file
app.delete('/files/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { userId } = req.query;
    const file = await File.findOneAndDelete({ _id: id, userId });
    if (!file) return res.status(404).json({ error: 'File not found or unauthorized.' });
    const filePath = path.join(__dirname, 'uploads', file.filename);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    res.status(200).json({ message: 'File deleted successfully.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error deleting file.' });
  }
});

// Root
app.get('/', (req, res) => res.send('CipherFiles API running.'));

app.listen(PORT, () => console.log(`🚀 Server running on http://localhost:${PORT}`));
