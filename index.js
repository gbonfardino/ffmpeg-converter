const express = require('express');
const { exec } = require('child_process');
const fs = require('fs');
const crypto = require('crypto');

const app = express();
app.use(express.json({ limit: '50mb' }));

// Endpoint principale per conversione audio
app.post('/convert', async (req, res) => {
  const { audio, inputFormat, outputFormat, sampleRate } = req.body;
  
  if (!audio) {
    return res.status(400).json({ error: 'Audio base64 required' });
  }

  // Default: PCM a 24kHz (output di Gemini TTS) → OGG/OPUS
  const inputFmt = inputFormat || 'raw';
  const outputFmt = outputFormat || 'ogg';
  const rate = sampleRate || 24000;
  
  const id = crypto.randomUUID();
  const inputFile = `/tmp/${id}.pcm`;
  const outputFile = `/tmp/${id}.${outputFmt}`;

  try {
    // Salva input PCM
    fs.writeFileSync(inputFile, Buffer.from(audio, 'base64'));

    // Comando ffmpeg per convertire PCM → OGG/OPUS
    // Input: signed 16-bit little-endian, mono, 24kHz (formato Gemini TTS)
    // Output: OGG con codec Opus (formato Telegram voice)
    const ffmpegCmd = `ffmpeg -y -f s16le -ar ${rate} -ac 1 -i ${inputFile} -c:a libopus -b:a 32k ${outputFile}`;
    
    await new Promise((resolve, reject) => {
      exec(ffmpegCmd, (error, stdout, stderr) => {
        if (error) {
          console.error('FFmpeg error:', stderr);
          reject(new Error(`FFmpeg failed: ${stderr}`));
        } else {
          resolve();
        }
      });
    });

    // Leggi output e converti in base64
    const outputBuffer = fs.readFileSync(outputFile);
    const outputBase64 = outputBuffer.toString('base64');

    // Pulizia file temporanei
    fs.unlinkSync(inputFile);
    fs.unlinkSync(outputFile);

    res.json({ 
      audio: outputBase64,
      mimeType: 'audio/ogg',
      format: outputFmt,
      success: true
    });

  } catch (error) {
    console.error('Conversion error:', error);
    
    // Pulizia in caso di errore
    try {
      if (fs.existsSync(inputFile)) fs.unlinkSync(inputFile);
      if (fs.existsSync(outputFile)) fs.unlinkSync(outputFile);
    } catch (e) {}
    
    res.status(500).json({ 
      error: error.message,
      success: false 
    });
  }
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ 
    status: 'ok',
    service: 'ffmpeg-converter',
    timestamp: new Date().toISOString()
  });
});

// Info endpoint
app.get('/', (req, res) => {
  res.json({
    name: 'FFmpeg Audio Converter',
    version: '1.0.0',
    endpoints: {
      'POST /convert': 'Convert audio (body: { audio: base64, inputFormat?, outputFormat?, sampleRate? })',
      'GET /health': 'Health check'
    }
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`🎵 FFmpeg converter running on port ${PORT}`);
});
