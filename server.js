const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const admin = require('firebase-admin');

const serviceKeyPath = path.join(__dirname, 'serviceAccountKey.json');
if (!fs.existsSync(serviceKeyPath)) {
  console.error('❌ Missing serviceAccountKey.json in backend/. Place your Firebase service account JSON there.');
  process.exit(1);
}

admin.initializeApp({
  credential: admin.credential.cert(require(serviceKeyPath)),
});

const app = express();
app.use(cors());
app.use(bodyParser.json());

const TOKENS_FILE = path.join(__dirname, 'tokens.json');

function loadTokens() {
  try {
    const data = fs.readFileSync(TOKENS_FILE, 'utf8');
    return JSON.parse(data || '[]');
  } catch (e) {
    return [];
  }
}

function saveTokens(list) {
  fs.writeFileSync(TOKENS_FILE, JSON.stringify(list, null, 2));
}

// Save new FCM token
app.post('/register-token', (req, res) => {
  const { uid, token } = req.body;
  if (!token) return res.status(400).send({ error: 'token required' });

  const tokens = loadTokens();
  if (!tokens.find((t) => t.token === token)) {
    tokens.push({ uid, token, createdAt: Date.now() });
    saveTokens(tokens);
  }
  res.send({ ok: true });
});

// Send Offer notification (multicast)
app.post('/send-offer', async (req, res) => {
  const { title, body, target } = req.body;
  const tokens = loadTokens();

  let targetTokens = [];
  if (!target || target === 'all') {
    targetTokens = tokens.map((t) => t.token);
  } else if (Array.isArray(target)) {
    targetTokens = tokens.filter((t) => target.includes(t.uid)).map((t) => t.token);
  } else {
    // treat target as single uid
    targetTokens = tokens.filter((t) => t.uid === target).map((t) => t.token);
  }

  if (targetTokens.length === 0) return res.status(400).send({ error: 'no tokens' });

  try {
    const message = {
      notification: {
        title: title || 'Offer from Rentelo',
        body: body || 'Check latest offers',
      },
      tokens: targetTokens,
    };
    const resp = await admin.messaging().sendMulticast(message);
    res.send({ success: true, resp });
  } catch (err) {
    console.error(err);
    res.status(500).send({ error: err.message });
  }
});

// For debug: list tokens
app.get('/tokens', (req, res) => {
  res.send(loadTokens());
});

const port = process.env.PORT || 4000;
app.listen(port, () => console.log('Backend running on', port));
