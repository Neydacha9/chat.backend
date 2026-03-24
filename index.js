const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { createClient } = require('@supabase/supabase-js');
const cors = require('cors');
require('dotenv').config();

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Получить последние 100 сообщений
app.get('/api/messages', async (req, res) => {
  const { data, error } = await supabase
    .from('messages')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);
  
  if (error) return res.status(500).json({ error: error.message });
  res.json(data.reverse());
});

// Загрузить картинку
app.post('/api/upload', express.json({ limit: '10mb' }), async (req, res) => {
  const { imageData, userEmail } = req.body;
  if (!imageData || !userEmail) {
    return res.status(400).json({ error: 'Missing data' });
  }

  const base64Data = imageData.split(',')[1];
  const buffer = Buffer.from(base64Data, 'base64');
  const fileName = `${Date.now()}_${userEmail.replace(/[^a-z0-9]/gi, '_')}.png`;

  const { data, error } = await supabase.storage
    .from('chat-images')
    .upload(fileName, buffer, {
      contentType: 'image/png',
      upsert: false
    });

  if (error) return res.status(500).json({ error: error.message });

  const { data: urlData } = supabase.storage
    .from('chat-images')
    .getPublicUrl(fileName);

  res.json({ imageUrl: urlData.publicUrl });
});

// WebSocket соединения
io.on('connection', (socket) => {
  console.log('Пользователь подключился');

  socket.on('send_message', async (data) => {
    const { text, userEmail, imageUrl } = data;
    
    const { data: newMessage, error } = await supabase
      .from('messages')
      .insert([{ text, user_email: userEmail, image_url: imageUrl || null }])
      .select()
      .single();
    
    if (!error && newMessage) {
      io.emit('new_message', newMessage);
    }
  });

  socket.on('disconnect', () => {
    console.log('Пользователь отключился');
  });
});

server.listen(process.env.PORT || 3001, () => {
  console.log(`Сервер запущен на порту ${process.env.PORT || 3001}`);
});