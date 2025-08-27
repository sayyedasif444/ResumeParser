import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import multer from 'multer';
import axios from 'axios';
import pkg from 'pg';
import FormData from 'form-data';
import puppeteer from 'puppeteer';

// Track in-progress questions generation per (user,batch,resume)
const inProgressQuestions = new Set();
const makeQuestionsKey = (userId, batchId, resumeId) => `${userId}:${batchId}:${resumeId}`;

dotenv.config();

const { Pool } = pkg;

const app = express();
app.use(cors({ origin: process.env.ALLOW_ORIGIN?.split(',') || true, credentials: true }));
app.use(express.json({ limit: '10mb' }));

// Logging helper
function log(...args) {
  console.log(new Date().toISOString(), '-', ...args);
}

// replace console.error with timestamped
function logError(...args) {
  console.error(new Date().toISOString(), '-', ...args);
}

// Database
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSLMODE === 'require' ? { rejectUnauthorized: false } : false
});

// Unified API URL
const UNIFIED_API_URL = process.env.UNIFIED_API_URL || 'http://unified-api:5010';

async function callUnifiedAnalyzeMultipart({ files, jobDescription }) {
  const form = new FormData();
  form.append('jobDescription', jobDescription);
  for (const f of files) {
    form.append('files', f.buffer, { filename: f.originalname, contentType: f.mimetype });
  }
      const resp = await axios.post(`${UNIFIED_API_URL}/analyze`, form, {
      headers: form.getHeaders(),
      maxContentLength: Infinity,
      maxBodyLength: Infinity,
      timeout: 600000 // 10 minutes
    });
  log('Unified analyze done', resp.data);
  return resp.data;
}

function normalizeQuestionsPayload(payload) {
  if (!payload) return payload;

  const stripCodeFences = (text) => {
    if (typeof text !== 'string') return text;
    const t = text.trim();
    // More permissive fence stripping: allow optional lang, CRLF, and trailing spaces
    const fenceRegex = /^```[a-zA-Z]*\s*[\r\n]+([\s\s]*?)\s*```\s*$/m;
    const m = t.match(fenceRegex);
    return m ? m[1] : t;
  };

  const tryParse = (text) => {
    if (typeof text !== 'string') return null;
    try { return JSON.parse(text); } catch {}
    // Fallback: extract JSON substring between first { and last }
    const first = text.indexOf('{');
    const last = text.lastIndexOf('}');
    if (first !== -1 && last !== -1 && last > first) {
      const candidate = text.slice(first, last + 1);
      try { return JSON.parse(candidate); } catch {}
    }
    return null;
  };

  if (typeof payload === 'string') {
    const stripped = stripCodeFences(payload);
    const parsed = tryParse(stripped);
    return parsed ?? { text: payload };
  }
  // Some providers return { row: '<json-string>' }
  if (typeof payload === 'object' && typeof payload.row === 'string') {
    const stripped = stripCodeFences(payload.row);
    const parsed = tryParse(stripped);
    return parsed ?? payload;
  }
  // Some providers return { raw: '<json-string or fenced>' }
  if (typeof payload === 'object' && typeof payload.raw === 'string') {
    const stripped = stripCodeFences(payload.raw);
    const parsed = tryParse(stripped);
    return parsed ?? { ...payload, raw_text: payload.raw };
  }
  return payload;
}

// Helper function to generate HTML for questions
function generateQuestionsHTML(questions, batchId, resumeId) {
  const isArrayShape = Array.isArray(questions);
  const overview = isArrayShape ? null : questions?.overview;
  const categories = isArrayShape ? (questions || []) : (Array.isArray(questions?.categories) ? questions.categories : []);
  const behavioral = isArrayShape
    ? ((questions.find?.(s => s.behavioral)?.behavioral?.questions) || [])
    : (questions?.behavioral?.questions || []);

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8">
      <title>Interview Questions</title>
      <style>
        body {
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
          line-height: 1.6;
          color: #333;
          max-width: 800px;
          margin: 0 auto;
          padding: 20px;
        }
        h1 { color: #2c3e50; border-bottom: 2px solid #3498db; padding-bottom: 10px; }
        h2 { color: #34495e; margin-top: 30px; }
        h3 { color: #7f8c8d; margin-top: 25px; }
        .overview { background: #f8f9fa; padding: 15px; border-radius: 5px; margin: 20px 0; }
        .category { margin: 20px 0; }
        .question { margin: 15px 0; padding: 10px; background: #fff; border-left: 4px solid #3498db; }
        .difficulty { display: inline-block; padding: 2px 8px; background: #e74c3c; color: white; border-radius: 3px; font-size: 0.8em; margin-left: 10px; }
        .difficulty.easy { background: #27ae60; }
        .difficulty.medium { background: #f39c12; }
        .difficulty.hard { background: #e74c3c; }
        .rationale { font-style: italic; color: #7f8c8d; margin-top: 5px; }
        .signals, .followups { margin-top: 8px; }
        .signals ul, .followups ul { margin: 5px 0; padding-left: 20px; }
        .project-name { font-weight: bold; color: #2c3e50; margin-bottom: 10px; }
        .meta { text-align: center; color: #7f8c8d; font-size: 0.9em; margin-bottom: 30px; }
      </style>
    </head>
    <body>
      <h1>Interview Questions</h1>
      <div class="meta">
        Generated on ${new Date().toLocaleDateString()} | Batch: ${batchId} | Resume: ${resumeId}
      </div>

      ${overview ? `
        <div class="overview">
          <h2>Overview</h2>
          ${overview.fit_summary ? `<p><strong>Fit Summary:</strong> ${overview.fit_summary}</p>` : ''}
          ${Array.isArray(overview.risk_areas) && overview.risk_areas.length > 0 ? `
            <p><strong>Risk Areas:</strong></p>
            <ul>${overview.risk_areas.map(r => `<li>${r}</li>`).join('')}</ul>
          ` : ''}
          ${overview.recommendation ? `<p><strong>Recommendation:</strong> ${overview.recommendation}</p>` : ''}
        </div>
      ` : ''}

      ${categories.map(cat => `
        <div class="category">
          <h2>${cat.name || 'Category'}</h2>
          ${Array.isArray(cat.questions) && cat.questions[0]?.question ? `
            ${cat.questions.map(q => `
              <div class="question">
                <strong>${q.question}</strong>
                ${q.difficulty ? `<span class="difficulty ${q.difficulty}">${q.difficulty}</span>` : ''}
                ${q.rationale ? `<div class="rationale">Why: ${q.rationale}</div>` : ''}
                ${Array.isArray(q.expected_signals) && q.expected_signals.length > 0 ? `
                  <div class="signals">
                    <strong>Expected Signals:</strong>
                    <ul>${q.expected_signals.map(s => `<li>${s}</li>`).join('')}</ul>
                  </div>
                ` : ''}
                ${Array.isArray(q.follow_ups) && q.follow_ups.length > 0 ? `
                  <div class="followups">
                    <strong>Follow-ups:</strong>
                    <ul>${q.follow_ups.map(f => `<li>${f}</li>`).join('')}</ul>
                  </div>
                ` : ''}
              </div>
            `).join('')}
          ` : ''}
          ${Array.isArray(cat.questions) && cat.questions.length > 0 && cat.questions[0]?.project_name ? `
            ${cat.questions.map(proj => `
              <div class="question">
                <div class="project-name">${proj.project_name}</div>
                ${(proj.questions || []).map(q => `
                  <div style="margin: 10px 0;">
                    <strong>${q.question}</strong>
                    ${q.angle ? `<span class="difficulty">${q.angle}</span>` : ''}
                    ${q.rationale ? `<div class="rationale">Why: ${q.rationale}</div>` : ''}
                    ${Array.isArray(q.expected_signals) && q.expected_signals.length > 0 ? `
                      <div class="signals">
                        <strong>Expected Signals:</strong>
                        <ul>${q.expected_signals.map(s => `<li>${s}</li>`).join('')}</ul>
                      </div>
                    ` : ''}
                  </div>
                `).join('')}
              </div>
            `).join('')}
          ` : ''}
        </div>
      `).join('')}

      ${behavioral.length > 0 ? `
        <div class="category">
          <h2>Behavioral Questions</h2>
          ${behavioral.map(q => `
            <div class="question">
              <strong>${q.question}</strong>
              ${q.signal ? `<div class="rationale">Signal: ${q.signal}</div>` : ''}
            </div>
          `).join('')}
        </div>
      ` : ''}
    </body>
    </html>
  `;
}

async function callUnifiedQuestions({ jobDescription, resumeJson }) {
  const resp = await axios.post(
    `${UNIFIED_API_URL}/questions`,
    { jobDescription, resumeJson: resumeJson || {} },
    { timeout: 120000 }
  );
  return normalizeQuestionsPayload(resp?.data);
}

// Ensure tables exist
async function ensureSchema() {
  await pool.query(`
    CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
    CREATE EXTENSION IF NOT EXISTS pgcrypto;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      email TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS resumes (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id INTEGER NOT NULL,
      filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_data BYTEA NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS upload_batches (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id INTEGER NOT NULL,
      job_description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      api1_status TEXT DEFAULT 'pending',
      api2_status TEXT DEFAULT 'pending',
      api1_result JSONB,
      api2_result JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS batch_files (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      batch_id UUID NOT NULL REFERENCES upload_batches(id) ON DELETE CASCADE,
      resume_id UUID NOT NULL REFERENCES resumes(id) ON DELETE CASCADE,
      filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS analyses (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id INTEGER NOT NULL,
      batch_id UUID NOT NULL REFERENCES upload_batches(id) ON DELETE CASCADE,
      resume_id UUID NOT NULL REFERENCES resumes(id) ON DELETE CASCADE,
      job_description TEXT NOT NULL,
      insights JSONB NOT NULL,
      questions JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    
    CREATE INDEX IF NOT EXISTS idx_upload_batches_user_id ON upload_batches(user_id);
    CREATE INDEX IF NOT EXISTS idx_upload_batches_status ON upload_batches(status);
    CREATE INDEX IF NOT EXISTS idx_batch_files_batch_id ON batch_files(batch_id);
    CREATE INDEX IF NOT EXISTS idx_analyses_batch_id ON analyses(batch_id);
  `);
  // Add questions column to analyses if missing
  await pool.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name='analyses' AND column_name='questions'
      ) THEN
        ALTER TABLE analyses ADD COLUMN questions JSONB;
      END IF;
    END $$;
  `);
}

const storage = multer.memoryStorage();
const upload = multer({ 
  storage,
  fileFilter: (req, file, cb) => {
    // Allow PDF and DOCX files
    if (file.mimetype === 'application/pdf' || 
        file.mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
      cb(null, true);
    } else {
      cb(new Error('Only PDF and DOCX files are allowed'), false);
    }
  },
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB limit
    files: 5 // Maximum 5 files per upload
  }
});

// Auth middleware using auth-builder
async function auth(req, res, next) {
  try {
    const accessToken = req.header('Authorization');
    if (!accessToken) return res.status(401).json({ error: 'missing_token' });

    const url = `${process.env.AUTH_BASE_URL || 'http://localhost:3000'}/api/auth/validate`;
    log('Auth validating token at', url);
    const response = await axios.get(url, { headers: { Authorization: accessToken } });
    if (!response.data?.valid) return res.status(401).json({ error: 'invalid_token' });
    req.user = response.data.user;
    log('Auth success for user', req.user?.id);
    return next();
  } catch (err) {
    logError('Auth error', err?.message);
    return res.status(401).json({ error: 'invalid_token' });
  }
}

// Auth-Builder base URL
const AUTH_BASE_URL = process.env.AUTH_BASE_URL || 'http://auth_builder_backend:3000';

// Authentication wrapper endpoints
// Login endpoint - forwards to auth-builder
app.post('/api/auth/login', async (req, res) => {
  try {
    log('Login request received');
    const { email, password } = req.body;
    
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const response = await axios.post(`${AUTH_BASE_URL}/api/auth/login`, {
      email,
      password
    }, {
      headers: {
        'Content-Type': 'application/json'
      }
    });

    log('Login successful for user:', response.data?.user?.email);
    res.json(response.data);
  } catch (error) {
    logError('Login error:', error?.response?.data || error?.message);
    if (error.response) {
      res.status(error.response.status).json(error.response.data);
    } else {
      res.status(500).json({ error: 'Internal server error' });
    }
  }
});

// Validate token endpoint - forwards to auth-builder
app.get('/api/auth/validate', async (req, res) => {
  try {
    const authHeader = req.header('Authorization');
    if (!authHeader) {
      return res.status(401).json({ error: 'Authorization header required' });
    }

    log('Token validation request');
    const response = await axios.get(`${AUTH_BASE_URL}/api/auth/validate`, {
      headers: {
        'Authorization': authHeader
      }
    });

    log('Token validation successful for user:', response.data?.user?.id);
    res.json(response.data);
  } catch (error) {
    logError('Token validation error:', error?.response?.data || error?.message);
    if (error.response) {
      res.status(error.response.status).json(error.response.data);
    } else {
      res.status(500).json({ error: 'Internal server error' });
    }
  }
});

// Refresh token endpoint - forwards to auth-builder
app.post('/api/auth/refresh', async (req, res) => {
  try {
    const { refresh_token } = req.body;
    
    if (!refresh_token) {
      return res.status(400).json({ error: 'Refresh token is required' });
    }

    log('Token refresh request');
    const response = await axios.post(`${AUTH_BASE_URL}/api/auth/refresh`, {
      refresh_token
    }, {
      headers: {
        'Content-Type': 'application/json'
      }
    });

    log('Token refresh successful');
    res.json(response.data);
  } catch (error) {
    logError('Token refresh error:', error?.response?.data || error?.message);
    if (error.response) {
      res.status(error.response.status).json(error.response.data);
    } else {
      res.status(500).json({ error: 'Internal server error' });
    }
  }
});

// Logout endpoint - forwards to auth-builder
app.post('/api/auth/logout', async (req, res) => {
  try {
    const authHeader = req.header('Authorization');
    if (!authHeader) {
      return res.status(401).json({ error: 'Authorization header required' });
    }

    log('Logout request');
    const response = await axios.post(`${AUTH_BASE_URL}/api/auth/logout`, {}, {
      headers: {
        'Authorization': authHeader
      }
    });

    log('Logout successful');
    res.json(response.data);
  } catch (error) {
    logError('Logout error:', error?.response?.data || error?.message);
    if (error.response) {
      res.status(error.response.status).json(error.response.data);
    } else {
      res.status(500).json({ error: 'Internal server error' });
    }
  }
});

// Validate OTP endpoint - forwards to auth-builder
app.post('/api/auth/validate-otp', async (req, res) => {
  try {
    const { email, otp } = req.body;
    
    if (!email || !otp) {
      return res.status(400).json({ error: 'Email and OTP are required' });
    }

    log('OTP validation request for:', email);
    const response = await axios.post(`${AUTH_BASE_URL}/api/auth/validate-otp`, {
      email,
      otp
    }, {
      headers: {
        'Content-Type': 'application/json'
      }
    });

    log('OTP validation successful for:', email);
    res.json(response.data);
  } catch (error) {
    logError('OTP validation error:', error?.response?.data || error?.message);
    if (error.response) {
      res.status(error.response.status).json(error.response.data);
    } else {
      res.status(500).json({ error: 'Internal server error' });
    }
  }
});

// Health
app.get('/health', (req, res) => res.json({ ok: true }));

// Upload multiple resumes and analyze
app.post('/api/analyze', auth, upload.array('files', 5), async (req, res) => {
  try {
    const { jobDescription } = req.body;
    const files = req.files;
    log('Received /api/analyze', { userId: req.user?.id, filesCount: files?.length, hasJD: !!jobDescription });
    
    if (!files || files.length === 0 || !jobDescription) {
      logError('Bad request: missing files or jobDescription');
      return res.status(400).json({ error: 'files_and_jobDescription_required' });
    }

    const client = await pool.connect();
    try {
      const userId = req.user.id;
      log('Creating upload batch');
      const batchResult = await client.query(`
        INSERT INTO upload_batches (user_id, job_description, status)
        VALUES ($1, $2, 'processing')
        RETURNING id
      `, [userId, jobDescription]);
      
      const batchId = batchResult.rows[0].id;
      log('Batch created', batchId);
      
      // Process each file
      const fileResults = [];
      for (const file of files) {
        log('Storing resume file', file.originalname, file.mimetype, file.size);
        const resumeResult = await client.query(`
          INSERT INTO resumes (user_id, filename, mime_type, file_data)
          VALUES ($1, $2, $3, $4)
          RETURNING id
        `, [userId, file.originalname, file.mimetype, file.buffer]);
        
        const resumeId = resumeResult.rows[0].id;
        // Attach resumeId to the in-memory file object so BG processor can link analyses
        file.resumeId = resumeId;
        
        await client.query(`
          INSERT INTO batch_files (batch_id, resume_id, filename, mime_type)
          VALUES ($1, $2, $3, $4)
        `, [batchId, resumeId, file.originalname, file.mimetype]);
        
        fileResults.push({ filename: file.originalname, resumeId, status: 'uploaded' });
      }
      
      await client.query(`
        UPDATE upload_batches 
        SET status = 'uploaded', updated_at = now()
        WHERE id = $1
      `, [batchId]);
      log('Batch marked uploaded', batchId);
      
      // Start background processing
      processBatchInBackground(batchId, files, jobDescription, userId).catch(e => logError('BG start error', e.message));
      
      res.json({ success: true, batchId, message: `Successfully uploaded ${files.length} files`, files: fileResults, status: 'uploaded' });
      
    } finally {
      client.release();
      log('DB client released');
    }
  } catch (err) {
    logError('Upload error:', err?.message);
    res.status(500).json({ error: 'upload_failed', details: err.message });
  }
});

// Background processing function
async function processBatchInBackground(batchId, files, jobDescription, userId) {
  let bgClient;
  try {
    log('BG start', { batchId, files: files.map(f => f.originalname) });
    
    // Get a new database client for background processing
    bgClient = await pool.connect();
    
    await bgClient.query(`
      UPDATE upload_batches 
      SET status = 'processing', updated_at = now()
      WHERE id = $1
    `, [batchId]);

    await bgClient.query(`
      UPDATE upload_batches 
      SET api1_status = 'processing', api2_status = 'pending', updated_at = now()
      WHERE id = $1
    `, [batchId]);

    // Call unified analyze PER FILE to ensure resume-specific insights
    const perFileResults = {};
    for (const file of files) {
      log('Calling unified analyze for', file.originalname);
      const singleAnalysis = await callUnifiedAnalyzeMultipart({ files: [file], jobDescription });
      log('Unified analyze done for', file.originalname);
      perFileResults[file.resumeId] = singleAnalysis;

      const insights = { unified_analysis: singleAnalysis };
      await bgClient.query(`
        INSERT INTO analyses (user_id, batch_id, resume_id, job_description, insights)
        VALUES ($1, $2, $3, $4, $5)
      `, [userId, batchId, file.resumeId, jobDescription, insights]);
    }
    log('Analyses saved for files');

    // Save an aggregated result on the batch keyed by resume_id for reference
    await bgClient.query(`
      UPDATE upload_batches 
      SET api1_status = 'completed', api1_result = $1, updated_at = now()
      WHERE id = $2
    `, [perFileResults, batchId]);
    log('Batch updated with aggregated analysis result');

    await bgClient.query(`
      UPDATE upload_batches 
      SET status = 'completed', updated_at = now()
      WHERE id = $1
    `, [batchId]);
    log('BG complete', batchId);

  } catch (error) {
    logError('Background processing error:', error?.message);
    if (bgClient) {
      await bgClient.query(`
        UPDATE upload_batches 
        SET status = 'failed', updated_at = now()
        WHERE id = $1
      `, [batchId]);
    }
  } finally {
    if (bgClient) {
      bgClient.release();
    }
  }
}

// Get upload batches (history)
app.get('/api/upload-batches', auth, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT 
        ub.id,
        ub.job_description,
        ub.status,
        ub.api1_status,
        ub.api2_status,
        ub.created_at,
        ub.updated_at,
        COUNT(bf.id) as file_count,
        ARRAY_AGG(bf.filename) as filenames
      FROM upload_batches ub
      LEFT JOIN batch_files bf ON ub.id = bf.batch_id
      WHERE ub.user_id = $1
      GROUP BY ub.id, ub.job_description, ub.status, ub.api1_status, ub.api2_status, ub.created_at, ub.updated_at
      ORDER BY ub.created_at DESC
    `, [req.user.id]);
    
    res.json({ batches: result.rows });
  } catch (err) {
    logError('Failed to load batches:', err);
    res.status(500).json({ error: 'list_failed' });
  }
});

// Get batch details
app.get('/api/upload-batches/:batchId', auth, async (req, res) => {
  try {
    const { batchId } = req.params;
    
    // Get batch info
    const batchResult = await pool.query(`
      SELECT * FROM upload_batches WHERE id = $1 AND user_id = $2
    `, [batchId, req.user.id]);
    
    if (batchResult.rows.length === 0) {
      return res.status(404).json({ error: 'batch_not_found' });
    }
    
    const batch = batchResult.rows[0];
    
    // Get files in batch
    const filesResult = await pool.query(`
      SELECT bf.*, r.filename, r.mime_type
      FROM batch_files bf
      JOIN resumes r ON bf.resume_id = r.id
      WHERE bf.batch_id = $1
    `, [batchId]);
    
    // Get analyses
    const analysesResult = await pool.query(`
      SELECT * FROM analyses WHERE batch_id = $1
    `, [batchId]);
    
    res.json({
      batch,
      files: filesResult.rows,
      analyses: analysesResult.rows
    });
    
  } catch (err) {
    logError('Failed to load batch details:', err);
    res.status(500).json({ error: 'load_failed' });
  }
});

// Generate questions for a batch by calling unified_api
// Generate questions for a specific resume within a batch
app.post('/api/upload-batches/:batchId/resumes/:resumeId/questions', auth, async (req, res) => {
  const { batchId } = req.params;
  const { resumeId } = req.params;
  let client;
  try {
    client = await pool.connect();
    const batchResult = await client.query(
      `SELECT * FROM upload_batches WHERE id = $1 AND user_id = $2`,
      [batchId, req.user.id]
    );
    if (batchResult.rows.length === 0) {
      return res.status(404).json({ error: 'batch_not_found' });
    }
    const batch = batchResult.rows[0];

     // If already completed, do not retrigger
    const existing = await client.query(
      `SELECT questions FROM analyses WHERE batch_id = $1 AND resume_id = $2 AND user_id = $3`,
      [batchId, resumeId, req.user.id]
    );
    const existingNormalized = existing.rows.length > 0 ? normalizeQuestionsPayload(existing.rows[0]?.questions) : null;
    if (existingNormalized) {
      return res.json({ status: 'completed', questions: existingNormalized, resumeId });
    }

    // If already in progress, return inprogress
    const key = makeQuestionsKey(req.user.id, batchId, resumeId);
    if (inProgressQuestions.has(key)) {
      return res.json({ status: 'inprogress' });
    }
    inProgressQuestions.add(key);

    // Fetch the unified analysis object keyed by resumeId
    const perFile = batch.api1_result || {};
    const unified = perFile[resumeId] || {};
    const resumeJson = unified?.candidate_profile || unified?.analysis?.candidate_profile || {};
    const questions = await callUnifiedQuestions({
      jobDescription: batch.job_description,
      resumeJson
    });

    // Upsert into analyses.questions for this resume
    await client.query(
      `UPDATE analyses SET questions = $1 WHERE batch_id = $2 AND resume_id = $3`,
      [questions, batchId, resumeId]
    );

    inProgressQuestions.delete(key);
    return res.json({ status: 'completed', questions, resumeId });
  } catch (err) {
    logError('Questions generation failed', err?.message);
    return res.status(500).json({ error: 'questions_failed', details: err?.message });
  } finally {
    if (client) client.release();
  }
});

// Fetch questions for a specific resume within a batch
app.get('/api/upload-batches/:batchId/resumes/:resumeId/questions', auth, async (req, res) => {
  const { batchId, resumeId } = req.params;
  try {
    const result = await pool.query(
      `SELECT questions FROM analyses WHERE batch_id = $1 AND resume_id = $2 AND user_id = $3`,
      [batchId, resumeId, req.user.id]
    );
    if (result.rows.length === 0) {
      return res.json({ status: 'pending' });
    }
    const normalized = normalizeQuestionsPayload(result.rows[0]?.questions);
    if (!normalized) return res.json({ status: 'pending' });
    return res.json({ status: 'completed', questions: normalized });
  } catch (err) {
    logError('Get questions failed', err?.message);
    return res.status(500).json({ error: 'questions_get_failed', details: err?.message });
  }
});

// Generate PDF for questions
app.get('/api/upload-batches/:batchId/resumes/:resumeId/questions/pdf', auth, async (req, res) => {
  const { batchId, resumeId } = req.params;
  try {
    // Get questions data
    const result = await pool.query(
      `SELECT questions FROM analyses WHERE batch_id = $1 AND resume_id = $2 AND user_id = $3`,
      [batchId, resumeId, req.user.id]
    );
    if (result.rows.length === 0 || !result.rows[0]?.questions) {
      return res.status(404).json({ error: 'questions_not_found' });
    }

    const questions = normalizeQuestionsPayload(result.rows[0].questions);
    if (!questions) {
      return res.status(404).json({ error: 'questions_not_found' });
    }

    // Generate HTML content
    const html = generateQuestionsHTML(questions, batchId, resumeId);

    // Generate PDF using puppeteer
    const browser = await puppeteer.launch({
      headless: 'new',
      executablePath: process.env.CHROME_PATH || '/usr/bin/chromium-browser',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-accelerated-2d-canvas',
        '--no-first-run',
        '--no-zygote',
        '--disable-gpu'
      ]
    });
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'networkidle0' });
    
    const pdfBuffer = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: {
        top: '20mm',
        right: '15mm',
        bottom: '20mm',
        left: '15mm'
      }
    });

    await browser.close();

    // Set response headers for PDF download
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="interview-questions-${batchId}-${resumeId}.pdf"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    res.setHeader('Cache-Control', 'no-cache');
    res.end(pdfBuffer, 'binary');

  } catch (err) {
    logError('PDF generation failed', err?.message);
    res.status(500).json({ error: 'pdf_generation_failed', details: err?.message });
  }
});

// List past analyses (legacy endpoint)
app.get('/api/analyses', auth, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, resume_id, job_description, insights, created_at FROM analyses WHERE user_id = $1 ORDER BY created_at DESC',
      [req.user.id]
    );
    res.json({ items: result.rows });
  } catch (err) {
    res.status(500).json({ error: 'list_failed' });
  }
});

// Minimal Crew/LLM integration placeholder
async function runCrewAnalysis({ files, jobDescription }) {
  // TODO: Replace placeholder call with real Crew API
  const endpoint = process.env.CREW_API_URL;
  const apiKey = process.env.CREW_API_KEY;
  
  if (endpoint && apiKey) {
    try {
      const resp = await axios.post(
        endpoint,
        { 
          jobDescription, 
          files: files.map(f => ({
            filename: f.originalname,
            content: f.buffer.toString('base64'),
            mimeType: f.mimetype
          }))
        },
        { headers: { Authorization: `Bearer ${apiKey}` } }
      );
      return resp.data;
    } catch {
      // fall through to mock
    }
  }
  
  // Mock response
  return {
    matchScore: 0.78,
    missingSkills: ["GraphQL", "Azure"],
    strengths: ["React", "Node.js"],
    summary: "Mocked Crew AI insights. Configure CREW_API_URL to enable real analysis."
  };
}

// Second API integration placeholder
async function runSecondAnalysis({ files, jobDescription }) {
  // TODO: Replace with real second API
  return {
    compatibilityScore: 0.82,
    recommendations: ["Update skills section", "Highlight relevant experience"],
    industryFit: "Technology",
    summary: "Mocked second API insights."
  };
}

const port = process.env.PORT || 5002;
ensureSchema()
  .then(() => app.listen(port, () => console.log(`Resume-Helper backend running on ${port}`)))
  .catch((err) => {
    logError('Failed to start server', err);
    process.exit(1);
  });


