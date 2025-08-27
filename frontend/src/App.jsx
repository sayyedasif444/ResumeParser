import React, { useEffect, useState } from 'react'
import axios from 'axios'
import {
  ThemeProvider,
  createTheme,
  CssBaseline,
  Box,
  Container,
  Paper,
  Typography,
  TextField,
  Button,
  Alert,
  CircularProgress,
  AppBar,
  Toolbar,
  IconButton,
  Card,
  CardContent,
  Grid,
  Chip,
  List,
  ListItem,
  ListItemText,
  ListItemIcon,
  LinearProgress,
  Drawer,
  ListItemButton,
  Badge,
  Divider,
  Collapse,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Tabs,
  Tab,
} from '@mui/material'
import {
  CloudUpload as CloudUploadIcon,
  Description as DescriptionIcon,
  Analytics as AnalyticsIcon,
  History as HistoryIcon,
  Person as PersonIcon,
  Logout as LogoutIcon,
  CheckCircle as CheckCircleIcon,
  Info as InfoIcon,
  FilePresent as FilePresentIcon,
  Refresh as RefreshIcon,
  Upload as UploadIcon,
  Schedule as ScheduleIcon,
  Done as DoneIcon,
  Menu as MenuIcon,
  Add as AddIcon,
  Folder as FolderIcon,
  Error as ErrorIcon,
  ExpandMore as ExpandMoreIcon,
} from '@mui/icons-material'

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'https://core.sigmatext.ai/ResumeParserAPI'

// Clean, minimal theme like Vercel
const theme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: '#000000',
    },
    background: {
      default: '#ffffff',
      paper: '#ffffff',
    },
    text: {
      primary: '#000000',
      secondary: '#666666',
    },
    divider: '#e5e5e5',
  },
  typography: {
    fontFamily:
      '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", "Roboto", sans-serif',
    h1: {
      fontSize: '2rem',
      fontWeight: 600,
      lineHeight: 1.2,
    },
    h2: {
      fontSize: '1.5rem',
      fontWeight: 600,
      lineHeight: 1.3,
    },
    h3: {
      fontSize: '1.25rem',
      fontWeight: 600,
      lineHeight: 1.4,
    },
    body1: {
      fontSize: '0.875rem',
      lineHeight: 1.5,
    },
    body2: {
      fontSize: '0.875rem',
      lineHeight: 1.5,
    },
  },
  shape: {
    borderRadius: 8,
  },
  components: {
    MuiButton: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 500,
          borderRadius: 6,
          padding: '8px 16px',
          fontSize: '0.875rem',
          boxShadow: 'none',
          border: '1px solid #e5e5e5',
          '&:hover': {
            boxShadow: 'none',
            borderColor: '#000000',
          },
        },
        contained: {
          backgroundColor: '#000000',
          color: '#ffffff',
          '&:hover': {
            backgroundColor: '#333333',
          },
        },
        outlined: {
          borderColor: '#e5e5e5',
          color: '#000000',
          '&:hover': {
            borderColor: '#000000',
            backgroundColor: 'rgba(0, 0, 0, 0.04)',
          },
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.1)',
          border: '1px solid #e5e5e5',
          borderRadius: 8,
        },
      },
    },
    MuiDrawer: {
      styleOverrides: {
        paper: {
          borderRight: '1px solid #e5e5e5',
          backgroundColor: '#fafafa',
        },
      },
    },
    MuiAppBar: {
      styleOverrides: {
        root: {
          backgroundColor: '#ffffff',
          borderBottom: '1px solid #e5e5e5',
          boxShadow: 'none',
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          borderRadius: 6,
          fontSize: '0.75rem',
          fontWeight: 500,
        },
      },
    },
    MuiTypography: {
      styleOverrides: {
        root: {
          color: '#000000',
        },
        caption: {
          color: '#000000',
        },
      },
    },
  },
})

function getToken() {
  return localStorage.getItem('accessToken')
}

function setToken(token) {
  localStorage.setItem('accessToken', token)
}

export default function App() {
  // Static assets
  const logoUrl = new URL('../logo.png', import.meta.url).href
  const [user, setUser] = useState(null)
  const [files, setFiles] = useState([])
  const [jobDesc, setJobDesc] = useState('')
  const [uploadBatches, setUploadBatches] = useState([])
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [uploadProgress, setUploadProgress] = useState(0)
  const [selectedBatch, setSelectedBatch] = useState(null)
  const [batchDetails, setBatchDetails] = useState(null)
  const [isPolling, setIsPolling] = useState(false)
  const [pollNote, setPollNote] = useState('')
  const [view, setView] = useState('upload') // 'upload' or 'details'
  const [expandedReqs, setExpandedReqs] = useState({})
  const [questionsLoading, setQuestionsLoading] = useState(false)
  const [questionsData, setQuestionsData] = useState({}) // Store questions per resume_id
  const [questionsOpen, setQuestionsOpen] = useState(false)
  const [questionsPolling, setQuestionsPolling] = useState(false)
  const [selectedFileIdx, setSelectedFileIdx] = useState(0)
  const [downloadingPDF, setDownloadingPDF] = useState(false)

// Active analysis object for the selected file (api1_result is keyed by resume_id); fallback to analyses table
  const activeResumeId = batchDetails?.files?.[selectedFileIdx]?.resume_id
  const analysisFromAnalyses = activeResumeId
    ? (batchDetails?.analyses || []).find(a => a.resume_id === activeResumeId)?.insights?.unified_analysis
    : null
  const activeApi1 = activeResumeId && batchDetails?.batch?.api1_result
    ? (batchDetails.batch.api1_result[activeResumeId] || analysisFromAnalyses || null)
    : (analysisFromAnalyses || null)

  const toggleRequirementExpanded = (idx) => {
    setExpandedReqs((prev) => ({ ...prev, [idx]: !prev[idx] }))
  }

  // Load questions for the current file
  const loadQuestionsForCurrentFile = async () => {
    if (!batchDetails?.batch?.id || !activeResumeId) return
    const token = getToken()
    if (!token) return
    
    try {
      console.log('Loading questions for resume:', activeResumeId)
      const existing = await axios.get(
        `${API_BASE_URL}/api/upload-batches/${batchDetails.batch.id}/resumes/${activeResumeId}/questions`,
        { headers: { Authorization: `Bearer ${token}` } },
      )
      console.log('Questions response:', existing.data)
      if (existing.data?.questions) {
        setQuestionsData(prev => ({ ...prev, [activeResumeId]: existing.data.questions }))
        console.log('Questions loaded for resume:', activeResumeId)
      }
    } catch (e) {
      console.error('Load questions failed', e)
    }
  }

  const generateQuestions = async () => {
    if (!batchDetails?.batch?.id || !activeResumeId) return
    
    console.log('Generate questions called for resume:', activeResumeId)
    console.log('Current questions data:', questionsData)
    
    // Check if questions already exist for this resume
    if (questionsData[activeResumeId]) {
      console.log('Questions already exist, opening modal')
      setQuestionsOpen(true)
      return
    }
    
    const token = getToken()
    if (!token) return
    setQuestionsLoading(true)
    try {
      // First, check if questions already exist for this resume
      const existing = await axios.get(
        `${API_BASE_URL}/api/upload-batches/${batchDetails.batch.id}/resumes/${activeResumeId}/questions`,
        { headers: { Authorization: `Bearer ${token}` } },
      )
      if (existing.data?.questions) {
        setQuestionsData(prev => ({ ...prev, [activeResumeId]: existing.data.questions }))
        setQuestionsOpen(true)
        return
      }

      // Trigger generation
      await axios.post(
        `${API_BASE_URL}/api/upload-batches/${batchDetails.batch.id}/resumes/${activeResumeId}/questions`,
        {},
        { headers: { Authorization: `Bearer ${token}` } },
      )

      // Poll GET until completed
      setQuestionsPolling(true)
      const start = Date.now()
      const poll = async () => {
        try {
          const r = await axios.get(
            `${API_BASE_URL}/api/upload-batches/${batchDetails.batch.id}/resumes/${activeResumeId}/questions`,
            { headers: { Authorization: `Bearer ${token}` } },
          )
          if (r.data?.questions) {
            setQuestionsData(prev => ({ ...prev, [activeResumeId]: r.data.questions }))
            setQuestionsOpen(true)
            setQuestionsPolling(false)
          } else if (Date.now() - start < 120000) {
            setTimeout(poll, 2500)
          } else {
            setQuestionsPolling(false)
          }
        } catch {
          setQuestionsPolling(false)
        }
      }
      poll()
    } catch (e) {
      console.error('Generate questions failed', e)
    } finally {
      setQuestionsLoading(false)
    }
  }

  const downloadQuestionsPDF = async () => {
    if (!batchDetails?.batch?.id || !activeResumeId) return
    const token = getToken()
    if (!token) return
    setDownloadingPDF(true)
    try {
      const response = await axios.get(
        `${API_BASE_URL}/api/upload-batches/${batchDetails.batch.id}/resumes/${activeResumeId}/questions/pdf`,
        { 
          headers: { Authorization: `Bearer ${token}` },
          responseType: 'blob'
        }
      )
      
      // Create download link
      const url = window.URL.createObjectURL(new Blob([response.data]))
      const link = document.createElement('a')
      link.href = url
      link.setAttribute('download', `interview-questions-${batchDetails.batch.id}-${activeResumeId}.pdf`)
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)
    } catch (e) {
      console.error('PDF download failed', e)
    } finally {
      setDownloadingPDF(false)
    }
  }

  useEffect(() => {
    const token = getToken()
    if (!token) return
    axios
      .get(`${API_BASE_URL}/api/auth/validate`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      .then((r) => {
        if (r.data?.valid) setUser(r.data.user)
      })
      .catch(() => {})
  }, [])

  const login = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      const r = await axios.post(`${API_BASE_URL}/api/auth/login`, {
        email,
        password,
      })
      if (r.data?.access_token) {
        setToken(r.data.access_token)
        setUser(r.data.user)
      } else {
        setError(r.data?.error || 'Login failed')
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Login failed')
    } finally {
      setLoading(false)
    }
  }

  const logout = () => {
    localStorage.removeItem('accessToken')
    setUser(null)
    setUploadBatches([])
    setSelectedBatch(null)
    setBatchDetails(null)
    setView('upload')
  }

  const handleFileChange = (event) => {
    const selectedFiles = Array.from(event.target.files)
    const validFiles = selectedFiles.filter(
      (file) =>
        file.type === 'application/pdf' ||
        file.type ===
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    )

    if (validFiles.length > 0) {
      setFiles(validFiles)
    }
  }

  const analyze = async () => {
    if (files.length === 0 || !jobDesc) return

    const token = getToken()
    if (!token) {
      setError('No authentication token available. Please log in again.')
      return
    }

    setLoading(true)
    setError('')
    setUploadProgress(0)

    try {
      const form = new FormData()
      files.forEach((file) => {
        form.append('files', file)
      })
      form.append('jobDescription', jobDesc)

      const progressInterval = setInterval(() => {
        setUploadProgress((prev) => Math.min(prev + 10, 90))
      }, 200)

      const r = await axios.post(`${API_BASE_URL}/api/analyze`, form, {
        headers: { Authorization: `Bearer ${token}` },
      })

      clearInterval(progressInterval)
      setUploadProgress(100)

      const newBatchId = r.data?.batchId
      // Move to details view for this batch and start polling
      setTimeout(() => {
        setUploadProgress(0)
        setFiles([])
        setJobDesc('')
        if (newBatchId) {
          setSelectedBatch(newBatchId)
          setView('details')
          setIsPolling(true)
          setPollNote('Uploading complete. Waiting for analysis to finish...')
          pollBatchUntilComplete(newBatchId)
        } else {
          // Fallback: refresh list
          loadUploadBatches()
          setView('details')
        }
      }, 500)
    } catch (err) {
      if (err.response?.status === 401) {
        setError('Authentication failed. Please log in again.')
        logout()
      } else {
        setError(err.response?.data?.error || 'Analysis failed')
      }
      setUploadProgress(0)
    } finally {
      setLoading(false)
    }
  }

  const pollBatchUntilComplete = async (batchId) => {
    let attempt = 0
    const maxAttempts = 120 // up to ~10 minutes with 5s interval
    const intervalMs = 5000
    const token = getToken()
    if (!token) return
    const timer = setInterval(async () => {
      attempt += 1
      try {
        const r = await axios.get(
          `${API_BASE_URL}/api/upload-batches/${batchId}`,
          {
            headers: { Authorization: `Bearer ${token}` },
          },
        )
        setBatchDetails(r.data)
        const s = r.data?.batch?.status
        const a1 = r.data?.batch?.api1_status
        if (s === 'completed' || a1 === 'completed') {
          clearInterval(timer)
          setIsPolling(false)
          setPollNote('')
          // Ensure sidebar reflects latest order/status
          loadUploadBatches()
        } else if (s === 'failed' || a1 === 'failed') {
          clearInterval(timer)
          setIsPolling(false)
          setPollNote('')
          loadUploadBatches()
        } else {
          setPollNote('Analyzing...')
        }
      } catch (e) {
        // keep polling but surface a soft note
        setPollNote('Waiting for backend...')
      }
      if (attempt >= maxAttempts) {
        clearInterval(timer)
        setIsPolling(false)
        setPollNote('Timed out while waiting for analysis.')
      }
    }, intervalMs)
  }

  const loadUploadBatches = async () => {
    try {
      const token = getToken()
      if (!token) {
        console.warn('No token available, skipping upload batches load')
        return
      }

      const r = await axios.get(`${API_BASE_URL}/api/upload-batches`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      setUploadBatches(r.data.batches || [])
    } catch (err) {
      console.error('Failed to load upload batches:', err)
      if (err.response?.status === 401) {
        console.warn('Token expired or invalid, clearing user session')
        logout()
      } else if (err.response?.status === 404) {
        console.warn(
          'Upload batches endpoint not found - API may not be ready yet',
        )
      }
    }
  }

  const loadBatchDetails = async (batchId) => {
    try {
      const token = getToken()
      if (!token) {
        console.warn('No token available, skipping batch details load')
        return
      }

      const r = await axios.get(
        `${API_BASE_URL}/api/upload-batches/${batchId}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      )
      setBatchDetails(r.data)
      setSelectedBatch(batchId)
      setView('details')
    } catch (err) {
      console.error('Failed to load batch details:', err)
      if (err.response?.status === 401) {
        console.warn('Token expired or invalid, clearing user session')
        logout()
      }
    }
  }

  useEffect(() => {
    if (user) loadUploadBatches()
  }, [user])

  // Load questions when file selection changes
  useEffect(() => {
    if (batchDetails?.batch?.id && activeResumeId) {
      console.log('File selection changed to:', selectedFileIdx, 'resume:', activeResumeId)
      // Close questions modal when switching files
      setQuestionsOpen(false)
      // Load questions for the new file
      loadQuestionsForCurrentFile()
    }
  }, [selectedFileIdx, batchDetails?.batch?.id, activeResumeId])

  // Clear questions data when batch changes
  useEffect(() => {
    if (batchDetails?.batch?.id) {
      console.log('Batch changed, clearing questions data')
      setQuestionsData({})
      setQuestionsOpen(false)
    }
  }, [batchDetails?.batch?.id])

  // Conditional auto-refresh - only when there are processing batches
 useEffect(() => {
    if (!user) return
    const interval = setInterval(() => {
      loadUploadBatches()
    }, 10000)
    return () => clearInterval(interval)
  }, [user])

  const getStatusColor = (status) => {
    switch (status) {
      case 'completed':
        return 'success'
      case 'processing':
        return 'warning'
      case 'failed':
        return 'error'
      default:
        return 'default'
    }
  }

  const getStatusIcon = (status) => {
    switch (status) {
      case 'completed':
        return <DoneIcon />
      case 'processing':
        return <ScheduleIcon />
      case 'failed':
        return <ErrorIcon />
      default:
        return <InfoIcon />
    }
  }

  if (!user) {
    return (
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <Box
          sx={{
            minHeight: '100vh',
            backgroundColor: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            p: 2,
          }}
        >
          <Container maxWidth="sm">
            <Paper
              elevation={0}
              sx={{
                p: 6,
                borderRadius: 12,
                textAlign: 'center',
                border: '1px solid #e5e5e5',
              }}
            >
              <Box sx={{ mb: 4 }}>
                <Box sx={{ width: 72, height: 72, mx: 'auto', mb: 2, borderRadius: 2, overflow: 'hidden', boxShadow: '0 2px 8px rgba(0,0,0,0.08)' }}>
                  <img src={logoUrl} alt="Resume Parser" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                </Box>
                <Typography variant="h1" component="h1" gutterBottom>
                  Resume Parser
                </Typography>
                <Typography variant="body1" color="text.secondary">
                  Sign in to analyze your resumes with AI-powered insights
                </Typography>
              </Box>

              {error && (
                <Alert severity="error" sx={{ mb: 4, borderRadius: 8 }}>
                  {error}
                </Alert>
              )}

              <Box component="form" onSubmit={login} sx={{ mt: 1 }}>
                <TextField
                  margin="normal"
                  required
                  fullWidth
                  id="email"
                  label="Email Address"
                  name="email"
                  autoComplete="email"
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  sx={{ mb: 3 }}
                  variant="outlined"
                  size="large"
                />
                <TextField
                  margin="normal"
                  required
                  fullWidth
                  name="password"
                  label="Password"
                  type="password"
                  id="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  sx={{ mb: 4 }}
                  variant="outlined"
                  size="large"
                />
                <Button
                  type="submit"
                  fullWidth
                  variant="contained"
                  size="large"
                  disabled={loading}
                  sx={{
                    py: 1.5,
                    fontSize: '1rem',
                    height: 48,
                    borderRadius: 8,
                  }}
                >
                  {loading ? <CircularProgress size={24} /> : 'Sign In'}
                </Button>
              </Box>
            </Paper>
          </Container>
        </Box>
      </ThemeProvider>
    )
  }

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Box
        sx={{ display: 'flex', height: '100vh', backgroundColor: '#ffffff' }}
      >
        {/* Left Sidebar - Uploads List */}
        <Box
          sx={{
            width: 280,
            borderRight: '1px solid #e5e5e5',
            backgroundColor: '#fafafa',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {/* Sidebar Header */}
          <Box
            sx={{
              p: 3,
              borderBottom: '1px solid #e5e5e5',
              backgroundColor: '#ffffff',
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
              <Box sx={{ width: 28, height: 28, mr: 1.5, borderRadius: 1, overflow: 'hidden' }}>
                <img src={logoUrl} alt="Logo" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              </Box>
              <Typography variant="h3" fontWeight={600}>
                Resume Parser
              </Typography>
            </Box>
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              onClick={() => setView('upload')}
              fullWidth
              sx={{ mb: 2 }}
            >
              New Upload
            </Button>
            <Button
              variant="outlined"
              startIcon={<RefreshIcon />}
              onClick={loadUploadBatches}
              fullWidth
              size="small"
            >
              Refresh
            </Button>
          </Box>

          {/* Uploads List */}
          <Box sx={{ flex: 1, overflow: 'auto', p: 2 }}>
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ mb: 2, fontWeight: 500 }}
            >
              Recent Uploads
            </Typography>

            {uploadBatches.length === 0 ? (
              <Box
                sx={{
                  textAlign: 'center',
                  py: 8,
                  color: 'text.secondary',
                }}
              >
                <FolderIcon sx={{ fontSize: 48, mb: 2, opacity: 0.5 }} />
                <Typography variant="body2">No uploads yet</Typography>
                <Typography variant="caption" sx={{ display: 'block', mt: 1 }}>
                  Start by creating your first upload
                </Typography>
              </Box>
            ) : (
              <List sx={{ p: 0 }}>
                {uploadBatches.map((batch) => (
                  <ListItem key={batch.id} disablePadding sx={{ mb: 0.5 }}>
                    <ListItemButton
                      onClick={() => loadBatchDetails(batch.id)}
                      selected={selectedBatch === batch.id}
                      sx={{
                        borderRadius: 4,
                        p: 1,
                        border: '1px solid',
                        borderColor:
                          selectedBatch === batch.id
                            ? '#000000'
                            : 'transparent',
                        backgroundColor:
                          selectedBatch === batch.id
                            ? '#000000'
                            : 'transparent',
                        color: '#000000',
                        '&:hover': {
                          backgroundColor:
                            selectedBatch === batch.id
                              ? '#000000'
                              : 'rgba(0,0,0,0.05)',
                        },
                        minHeight: 32,
                        display: 'flex',
                        alignItems: 'center',
                      }}
                    >
                      <ListItemText
                        primary={
                          <Typography
                            variant="caption"
                            fontWeight={500}
                            noWrap
                            sx={{
                              flexGrow: 1,
                              color: '#000000 !important',
                              fontSize: '0.75rem',
                              lineHeight: 1.2,
                              '&.MuiTypography-root': {
                                color: '#000000 !important',
                              },
                            }}
                          >
                            {batch.job_description.slice(0, 40)}...
                          </Typography>
                        }
                        sx={{
                          my: 0,
                          py: 0,
                          '& .MuiTypography-root': {
                            color: '#000000 !important',
                          },
                        }}
                      />
                      {batch.status === 'failed' && (
                        <Box
                          sx={{
                            ml: 'auto',
                            color: '#d32f2f',
                            display: 'flex',
                            alignItems: 'center',
                          }}
                        >
                          <ErrorIcon sx={{ fontSize: 16, color: '#d32f2f' }} />
                        </Box>
                      )}
                    </ListItemButton>
                  </ListItem>
                ))}
              </List>
            )}
          </Box>

          {/* User Info */}
          <Box
            sx={{
              p: 2,
              borderTop: '1px solid #e5e5e5',
              backgroundColor: '#ffffff',
            }}
          >
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center' }}>
                <Box
                  sx={{
                    width: 32,
                    height: 32,
                    backgroundColor: '#000000',
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    mr: 2,
                  }}
                >
                  <PersonIcon sx={{ color: '#ffffff', fontSize: 16 }} />
                </Box>
                <Typography variant="body2" noWrap sx={{ maxWidth: 120 }}>
                  {user?.email}
                </Typography>
              </Box>
              <IconButton
                onClick={logout}
                size="small"
                sx={{ color: 'text.secondary' }}
              >
                <LogoutIcon />
              </IconButton>
            </Box>
          </Box>
        </Box>

        {/* Right Side - Main Content */}
        <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          {/* Top Bar */}
          <Box
            sx={{
              p: 3,
              borderBottom: '1px solid #e5e5e5',
              backgroundColor: '#ffffff',
              color: '#000000',
            }}
          >
            <Typography variant="h2" fontWeight={600} sx={{ color: '#000000' }}>
              {view === 'upload' ? 'New Upload' : 'Upload Details'}
            </Typography>
            <Typography variant="body2" color="#666666">
              {view === 'upload'
                ? 'Upload your resumes and analyze them against job descriptions'
                : 'View analysis results and file information'}
            </Typography>
          </Box>

          {/* Main Content Area */}
          <Box sx={{ flex: 1, overflow: 'auto', p: 3 }}>
            {view === 'upload' ? (
              /* Upload Interface */
              <Box sx={{ maxWidth: '100%' }}>
                <Card sx={{ mb: 3 }}>
                  <CardContent sx={{ p: 4 }}>
                    <Typography variant="h3" gutterBottom sx={{ mb: 3 }}>
                      Upload Resumes
                    </Typography>

                    {error && (
                      <Alert severity="error" sx={{ mb: 3, borderRadius: 6 }}>
                        {error}
                      </Alert>
                    )}

                    {/* File Upload */}
                    <Box sx={{ mb: 4 }}>
                      <input
                        accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                        style={{ display: 'none' }}
                        id="file-upload"
                        type="file"
                        multiple
                        onChange={handleFileChange}
                      />
                      <label htmlFor="file-upload">
                        <Button
                          variant="outlined"
                          component="span"
                          startIcon={<CloudUploadIcon />}
                          sx={{
                            p: 3,
                            borderWidth: 2,
                            borderStyle: 'dashed',
                            borderColor: '#e5e5e5',
                            width: '100%',
                            height: 120,
                            flexDirection: 'column',
                            '&:hover': {
                              borderColor: '#000000',
                              backgroundColor: '#fafafa',
                            },
                          }}
                        >
                          <Typography variant="body1" sx={{ mb: 1 }}>
                            Choose Files (PDF/DOCX)
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            Drag and drop or click to browse
                          </Typography>
                        </Button>
                      </label>

                      {files.length > 0 && (
                        <Box sx={{ mt: 3 }}>
                          <Typography
                            variant="body2"
                            color="text.secondary"
                            gutterBottom
                            fontWeight={500}
                          >
                            Selected Files ({files.length}):
                          </Typography>
                          {files.map((file, index) => (
                            <Box
                              key={index}
                              sx={{
                                display: 'flex',
                                alignItems: 'center',
                                p: 2,
                                backgroundColor: '#fafafa',
                                borderRadius: 6,
                                mb: 1,
                              }}
                            >
                              <FilePresentIcon
                                sx={{ mr: 2, color: 'text.secondary' }}
                              />
                              <Typography variant="body2" sx={{ flexGrow: 1 }}>
                                {file.name}
                              </Typography>
                              <Chip
                                label={
                                  file.type && file.type.includes('pdf')
                                    ? 'PDF'
                                    : 'DOCX'
                                }
                                size="small"
                                variant="outlined"
                                sx={{ fontSize: '0.75rem' }}
                              />
                            </Box>
                          ))}
                        </Box>
                      )}
                    </Box>

                    {/* Job Description */}
                    <Box sx={{ mb: 4 }}>
                      <Typography variant="body1" gutterBottom fontWeight={500}>
                        Job Description
                      </Typography>
                      <TextField
                        fullWidth
                        multiline
                        rows={6}
                        placeholder="Paste the job description here..."
                        value={jobDesc}
                        onChange={(e) => setJobDesc(e.target.value)}
                        variant="outlined"
                        sx={{
                          '& .MuiOutlinedInput-root': {
                            backgroundColor: '#fafafa',
                          },
                        }}
                      />
                    </Box>

                    {/* Upload Progress */}
                    {uploadProgress > 0 && (
                      <Box sx={{ mb: 4 }}>
                        <Box
                          sx={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            mb: 1,
                          }}
                        >
                          <Typography variant="body2" fontWeight={500}>
                            Uploading...
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            {uploadProgress}%
                          </Typography>
                        </Box>
                        <LinearProgress
                          variant="determinate"
                          value={uploadProgress}
                          sx={{
                            height: 6,
                            borderRadius: 3,
                            backgroundColor: '#f0f0f0',
                            '& .MuiLinearProgress-bar': {
                              borderRadius: 3,
                              backgroundColor: '#000000',
                            },
                          }}
                        />
                      </Box>
                    )}

                    {/* Analyze Button */}
                    <Button
                      variant="contained"
                      onClick={analyze}
                      disabled={
                        loading || files.length === 0 || !jobDesc.trim()
                      }
                      startIcon={
                        loading ? (
                          <CircularProgress size={20} />
                        ) : (
                          <AnalyticsIcon />
                        )
                      }
                      fullWidth
                      sx={{ py: 1.5, height: 48 }}
                    >
                      {loading
                        ? 'Analyzing...'
                        : `Analyze ${files.length} Resume${
                            files.length > 1 ? 's' : ''
                          }`}
                    </Button>
                  </CardContent>
                </Card>

                {/* Info Card */}
                <Card>
                  <CardContent sx={{ p: 3 }}>
                    <Typography
                      variant="h3"
                      gutterBottom
                      sx={{ mb: 2, fontSize: '1.125rem' }}
                    >
                      Supported Formats
                    </Typography>
                    <Box
                      sx={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(2, 1fr)',
                        gap: 2,
                      }}
                    >
                      <Box
                        sx={{
                          p: 2,
                          backgroundColor: '#fafafa',
                          borderRadius: 6,
                        }}
                      >
                        <Typography variant="body2" fontWeight={500}>
                          PDF
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          Portable Document Format
                        </Typography>
                      </Box>
                      <Box
                        sx={{
                          p: 2,
                          backgroundColor: '#fafafa',
                          borderRadius: 6,
                        }}
                      >
                        <Typography variant="body2" fontWeight={500}>
                          DOCX
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          Microsoft Word Document
                        </Typography>
                      </Box>
                    </Box>
                    <Box
                      sx={{
                        mt: 2,
                        p: 2,
                        backgroundColor: '#fafafa',
                        borderRadius: 6,
                      }}
                    >
                      <Typography variant="body2" fontWeight={500}>
                        Limits
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        Up to 5 files, 10MB each
                      </Typography>
                    </Box>
                  </CardContent>
                </Card>
              </Box>
            ) : (
              /* Details View */
              <Box>
                {/* Processing banner for the selected batch */}
                {(isPolling ||
                  (batchDetails?.batch &&
                    (batchDetails.batch.status === 'processing' ||
                      batchDetails.batch.api1_status === 'processing'))) && (
                  <Box
                    sx={{
                      mb: 2,
                      p: 2,
                      borderRadius: 2,
                      backgroundColor: '#fff8e1',
                      border: '1px solid #ffe082',
                    }}
                  >
                    <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
                      <ScheduleIcon sx={{ mr: 1, color: '#ff8f00' }} />
                      <Typography
                        variant="body2"
                        fontWeight={600}
                        sx={{ color: '#ff8f00' }}
                      >
                        Processing selected upload...
                      </Typography>
                    </Box>
                    <LinearProgress
                      sx={{
                        height: 6,
                        borderRadius: 3,
                        '& .MuiLinearProgress-bar': {
                          backgroundColor: '#ff8f00',
                        },
                      }}
                    />
                    {pollNote && (
                      <Typography
                        variant="caption"
                        sx={{ mt: 1, display: 'block', color: '#a66a00' }}
                      >
                        {pollNote}
                      </Typography>
                    )}
                  </Box>
                )}

                {batchDetails ? (
                  <Card>
                    <CardContent sx={{ p: 4 }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', mb: 4, justifyContent: 'space-between' }}>
                        <Box
                          sx={{
                            p: 2,
                            backgroundColor: '#f0f0f0',
                            borderRadius: 8,
                            mr: 3,
                          }}
                        >
                          {batchDetails.batch.status === 'completed' ? (
                            <CheckCircleIcon
                              sx={{ color: '#2e7d32', fontSize: 24 }}
                            />
                          ) : (
                            <ScheduleIcon
                              sx={{ color: '#ff8f00', fontSize: 24 }}
                            />
                          )}
                        </Box>
                        <Box sx={{ flex: 1 }}>
                          <Typography variant="h3" gutterBottom>
                            {batchDetails.batch.status === 'completed'
                              ? 'Analysis Complete'
                              : 'Processing'}
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            {batchDetails.files.length} file(s)
                          </Typography>
                        </Box>
                        <Button
                          variant="contained"
                          onClick={generateQuestions}
                          disabled={questionsLoading || batchDetails.batch.status !== 'completed'}
                          startIcon={questionsLoading ? <CircularProgress size={18} /> : <AnalyticsIcon />}
                          sx={{ minWidth: 200 }}
                        >
                          {questionsData[activeResumeId] ? 'Show Questions' : questionsLoading ? 'Generating…' : 'Generate Questions'}
                        </Button>
                      </Box>

                      {/* Files Tabs */}
                      <Box sx={{ mb: 4 }}>
                        <Typography variant="body1" gutterBottom fontWeight={500} sx={{ mb: 1 }}>Files</Typography>
                        <Tabs value={selectedFileIdx} onChange={(_, v) => setSelectedFileIdx(v)} variant="scrollable" scrollButtons="auto">
                          {batchDetails.files.map((file, idx) => (
                            <Tab key={idx} label={file.filename} />
                          ))}
                        </Tabs>
                        {/* Active file pill */}
                        <Box sx={{ mt: 1, display: 'flex', alignItems: 'center', p: 1.25, backgroundColor: '#fafafa', borderRadius: 1 }}>
                          <FilePresentIcon sx={{ mr: 2, color: 'text.secondary' }} />
                          <Typography variant="body2" sx={{ flexGrow: 1 }}>{batchDetails.files[selectedFileIdx]?.filename}</Typography>
                          <Chip size="small" variant="outlined" label={(batchDetails.files[selectedFileIdx]?.mime_type || '').includes('pdf') ? 'PDF' : 'DOCX'} />
                        </Box>
                      </Box>

                      {/* Analysis Summary UI */}
                      <Box sx={{ display: 'grid', gap: 16 }}>
                        {activeApi1 ? (
                          <Box>
                            {/* Executive Summary */}
                            <Box
                              sx={{
                                p: 4,
                                backgroundColor: '#e8f5e8',
                                borderRadius: 8,
                                border: '2px solid #28a745',
                                mb: 3,
                              }}
                            >
                              <Box
                                sx={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  mb: 2,
                                }}
                              >
                                <Box
                                  sx={{
                                    p: 2,
                                    backgroundColor: '#28a745',
                                    borderRadius: '50%',
                                    mr: 2,
                                  }}
                                >
                                  <CheckCircleIcon
                                    sx={{ color: '#fff', fontSize: 24 }}
                                  />
                                </Box>
                                <Box>
                                  <Typography
                                    variant="h3"
                                    sx={{ color: '#28a745', mb: 0.5 }}
                                  >
                                    ANALYSIS COMPLETE
                                  </Typography>
                                  <Typography
                                    variant="body2"
                                    color="text.secondary"
                                  >
                                    Overall Fit Score:{' '}
                                    {activeApi1?.analysis?.overall?.fit_score || 0}
                                    %
                                  </Typography>
                                </Box>
                              </Box>
                              <Typography
                                variant="body1"
                                sx={{ fontStyle: 'italic', color: '#155724' }}
                              >
                                "
                                {activeApi1?.analysis?.overall?.rationale ||
                                  'Analysis completed successfully'}
                                "
                              </Typography>
                            </Box>

                            <Box
                              sx={{
                                display: 'grid',
                                gridTemplateColumns: '1.2fr 1fr',
                                gap: 3,
                              }}
                            >
                              {/* Left: Scores and Insights */}
                              <Box sx={{ display: 'grid', gap: 3 }}>
                                <Box
                                  sx={{
                                    p: 3,
                                    backgroundColor: '#fafafa',
                                    borderRadius: 6,
                                  }}
                                >
                                  <Typography
                                    variant="body1"
                                    fontWeight={700}
                                    sx={{ mb: 1 }}
                                  >
                                    Overall Fit
                                  </Typography>
                                  <Typography
                                    variant="h2"
                                    sx={{ fontSize: '1.75rem', mb: 0.5 }}
                                  >
                                    {activeApi1?.analysis?.overall?.fit_score ?? '--'}
                                    %
                                  </Typography>
                                  <Chip
                                    size="small"
                                    label={`${
                                      activeApi1?.analysis?.overall?.band || 'n/a'
                                    } • ${
                                      activeApi1?.analysis?.overall?.recommendation || 'n/a'
                                    }`}
                                  />
                                  {activeApi1?.analysis?.overall?.rationale && (
                                    <Typography
                                      variant="body2"
                                      color="text.secondary"
                                      sx={{ mt: 1 }}
                                    >
                                      {activeApi1.analysis.overall.rationale}
                                    </Typography>
                                  )}
                                </Box>

                                <Box
                                  sx={{
                                    p: 3,
                                    backgroundColor: '#fafafa',
                                    borderRadius: 6,
                                  }}
                                >
                                  <Typography
                                    variant="body1"
                                    fontWeight={700}
                                    sx={{ mb: 2 }}
                                  >
                                    Category Scores
                                  </Typography>
                                  {Object.entries(
                                    activeApi1?.analysis?.category_scores || {},
                                  ).map(([k, v]) => (
                                    <Box key={k} sx={{ mb: 1.5 }}>
                                      <Box
                                        sx={{
                                          display: 'flex',
                                          justifyContent: 'space-between',
                                        }}
                                      >
                                        <Typography
                                          variant="body2"
                                          sx={{ textTransform: 'capitalize' }}
                                        >
                                          {k.replace('_', ' ')}
                                        </Typography>
                                        <Typography
                                          variant="body2"
                                          fontWeight={600}
                                        >
                                          {v?.score ?? 0}
                                        </Typography>
                                      </Box>
                                      <LinearProgress
                                        variant="determinate"
                                        value={Number(v?.score ?? 0)}
                                        sx={{
                                          height: 6,
                                          borderRadius: 3,
                                          mt: 0.5,
                                        }}
                                      />
                                    </Box>
                                  ))}
                                </Box>

                                <Box
                                  sx={{
                                    p: 3,
                                    backgroundColor: '#fafafa',
                                    borderRadius: 6,
                                  }}
                                >
                                  <Typography
                                    variant="body1"
                                    fontWeight={700}
                                    sx={{ mb: 1 }}
                                  >
                                    Keyword Coverage
                                  </Typography>
                                  <Typography variant="h3" sx={{ mb: 1 }}>
                                    {activeApi1?.analysis?.keyword_coverage?.coverage_pct ?? '--'}
                                    % coverage
                                  </Typography>
                                  {activeApi1?.analysis?.keyword_coverage?.missing_keywords
                                    ?.length > 0 && (
                                    <Box>
                                      <Typography
                                        variant="body2"
                                        color="text.secondary"
                                        sx={{ mb: 1 }}
                                      >
                                        Missing keywords:
                                      </Typography>
                                      <Box
                                        sx={{
                                          display: 'flex',
                                          flexWrap: 'wrap',
                                          gap: 1,
                                        }}
                                      >
                                        {activeApi1.analysis.keyword_coverage.missing_keywords.map(
                                          (mk, i) => (
                                            <Chip
                                              key={i}
                                              label={mk}
                                              size="small"
                                            />
                                          ),
                                        )}
                                      </Box>
                                    </Box>
                                  )}
                                </Box>

                                {/* Requirements section removed per request */}
                              </Box>

                              {/* Right: Profile and Skills */}
                              <Box sx={{ display: 'grid', gap: 3 }}>
                                {/* Candidate Profile */}
                                <Box
                                  sx={{
                                    p: 3,
                                    backgroundColor: '#fafafa',
                                    borderRadius: 6,
                                  }}
                                >
                                  <Typography
                                    variant="body1"
                                    fontWeight={700}
                                    sx={{ mb: 2 }}
                                  >
                                    Candidate Profile
                                  </Typography>
                                  <Box sx={{ display: 'grid', gap: 1.5 }}>
                                    <Box
                                      sx={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                      }}
                                    >
                                      <Typography
                                        variant="body2"
                                        color="text.secondary"
                                      >
                                        Name:
                                      </Typography>
                                      <Typography
                                        variant="body2"
                                        fontWeight={600}
                                      >
                                        {activeApi1?.candidate_profile?.name ||
                                          'Not specified'}
                                      </Typography>
                                    </Box>
                                    <Box
                                      sx={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                      }}
                                    >
                                      <Typography
                                        variant="body2"
                                        color="text.secondary"
                                      >
                                        Current Role:
                                      </Typography>
                                      <Typography
                                        variant="body2"
                                        fontWeight={600}
                                      >
                                        {activeApi1?.candidate_profile?.current_title ||
                                          '-'}
                                      </Typography>
                                    </Box>
                                    <Box
                                      sx={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                      }}
                                    >
                                      <Typography
                                        variant="body2"
                                        color="text.secondary"
                                      >
                                        Company:
                                      </Typography>
                                      <Typography
                                        variant="body2"
                                        fontWeight={600}
                                      >
                                        {activeApi1?.candidate_profile?.current_company || '-'}
                                      </Typography>
                                    </Box>
                                    <Box
                                      sx={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                      }}
                                    >
                                      <Typography
                                        variant="body2"
                                        color="text.secondary"
                                      >
                                        Experience:
                                      </Typography>
                                      <Typography
                                        variant="body2"
                                        fontWeight={600}
                                      >
                                        {activeApi1?.candidate_profile?.total_experience_years || 0}{' '}
                                        years
                                      </Typography>
                                    </Box>
                                    <Box
                                      sx={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                      }}
                                    >
                                      <Typography
                                        variant="body2"
                                        color="text.secondary"
                                      >
                                        Seniority:
                                      </Typography>
                                      <Typography
                                        variant="body2"
                                        fontWeight={600}
                                      >
                                        {activeApi1?.candidate_profile?.seniority_inferred || '-'}
                                      </Typography>
                                    </Box>
                                    {activeApi1?.candidate_profile?.contact?.email && (
                                      <Box
                                        sx={{
                                          display: 'flex',
                                          justifyContent: 'space-between',
                                        }}
                                      >
                                        <Typography
                                          variant="body2"
                                          color="text.secondary"
                                        >
                                          Email:
                                        </Typography>
                                        <Typography
                                          variant="body2"
                                          fontWeight={600}
                                          sx={{ fontSize: '0.75rem' }}
                                        >
                                          {activeApi1.candidate_profile.contact.email}
                                        </Typography>
                                      </Box>
                                    )}
                                  </Box>
                                </Box>

                                {/* Job Profile */}
                                <Box
                                  sx={{
                                    p: 3,
                                    backgroundColor: '#fafafa',
                                    borderRadius: 6,
                                  }}
                                >
                                  <Typography
                                    variant="body1"
                                    fontWeight={700}
                                    sx={{ mb: 2 }}
                                  >
                                    Job Profile
                                  </Typography>
                                  <Box sx={{ display: 'grid', gap: 1.5 }}>
                                    <Box
                                      sx={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                      }}
                                    >
                                      <Typography
                                        variant="body2"
                                        color="text.secondary"
                                      >
                                        Title:
                                      </Typography>
                                      <Typography
                                        variant="body2"
                                        fontWeight={600}
                                      >
                                        {activeApi1?.job_profile?.title || '-'}
                                      </Typography>
                                    </Box>
                                    <Box
                                      sx={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                      }}
                                    >
                                      <Typography
                                        variant="body2"
                                        color="text.secondary"
                                      >
                                        Location:
                                      </Typography>
                                      <Typography
                                        variant="body2"
                                        fontWeight={600}
                                      >
                                        {activeApi1?.job_profile?.location || '-'}
                                      </Typography>
                                    </Box>
                                    <Box
                                      sx={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                      }}
                                    >
                                      <Typography
                                        variant="body2"
                                        color="text.secondary"
                                      >
                                        Level:
                                      </Typography>
                                      <Typography
                                        variant="body2"
                                        fontWeight={600}
                                      >
                                        {activeApi1?.job_profile?.level || '-'}
                                      </Typography>
                                    </Box>
                                    <Box
                                      sx={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                      }}
                                    >
                                      <Typography
                                        variant="body2"
                                        color="text.secondary"
                                      >
                                        Required Experience:
                                      </Typography>
                                      <Typography
                                        variant="body2"
                                        fontWeight={600}
                                      >
                                        {activeApi1?.analysis?.experience_alignment?.years_required || '-'}{' '}
                                        years
                                      </Typography>
                                    </Box>
                                  </Box>
                                </Box>

                                {/* Job Description Summary */}
                                <Box
                                  sx={{
                                    p: 3,
                                    backgroundColor: '#fafafa',
                                    borderRadius: 6,
                                  }}
                                >
                                  <Typography
                                    variant="body1"
                                    fontWeight={700}
                                    sx={{ mb: 2 }}
                                  >
                                    Job Description
                                  </Typography>
                                  <Typography
                                    variant="body2"
                                    color="text.secondary"
                                    sx={{
                                      fontSize: '0.8rem',
                                      lineHeight: 1.5,
                                      maxHeight: 120,
                                      overflow: 'auto',
                                      p: 1.5,
                                      backgroundColor: '#fff',
                                      borderRadius: 1,
                                      border: '1px solid #e0e0e0',
                                    }}
                                  >
                                    {(() => {
                                      const desc =
                                        batchDetails?.batch?.job_description ||
                                        'No job description available'
                                      return desc.length > 300
                                        ? desc.substring(0, 300) + '...'
                                        : desc
                                    })()}
                                  </Typography>
                                </Box>

                                <Box
                                  sx={{
                                    p: 3,
                                    backgroundColor: '#fafafa',
                                    borderRadius: 6,
                                  }}
                                >
                                  <Typography
                                    variant="body1"
                                    fontWeight={700}
                                    sx={{ mb: 2 }}
                                  >
                                    Skills Alignment
                                  </Typography>
                                  <Box sx={{ display: 'grid', gap: 1 }}>
                                    {(
                                      activeApi1?.analysis?.skills_alignment?.skills || []
                                    )
                                      .slice(0, 12)
                                      .map((s, i) => (
                                        <Box
                                          key={i}
                                          sx={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: 1,
                                            p: 1.25,
                                            borderRadius: 1,
                                            backgroundColor: '#fff',
                                          }}
                                        >
                                          {s.matched ? (
                                            <CheckCircleIcon
                                              sx={{ color: '#2e7d32' }}
                                            />
                                          ) : (
                                            <ErrorIcon
                                              sx={{ color: '#d32f2f' }}
                                            />
                                          )}
                                          <Typography
                                            variant="body2"
                                            sx={{ flex: 1 }}
                                          >
                                            {s.canonical_name}
                                          </Typography>
                                          <Chip
                                            size="small"
                                            label={`${s.match_score ?? 0}`}
                                          />
                                        </Box>
                                      ))}
                                  </Box>
                                </Box>

                                <Box
                                  sx={{
                                    p: 3,
                                    backgroundColor: '#fafafa',
                                    borderRadius: 6,
                                  }}
                                >
                                  <Typography
                                    variant="body1"
                                    fontWeight={700}
                                    sx={{ mb: 2 }}
                                  >
                                    Timeline
                                  </Typography>
                                  {(
                                    activeApi1?.analysis?.timeline?.positions || []
                                  ).length === 0 ? (
                                    <Typography
                                      variant="body2"
                                      color="text.secondary"
                                    >
                                      No timeline data
                                    </Typography>
                                  ) : (
                                    <Box sx={{ display: 'grid', gap: 1 }}>
                                      {(
                                        activeApi1?.analysis?.timeline?.positions || []
                                      ).map((t, i) => (
                                        <Box
                                          key={i}
                                          sx={{
                                            p: 1.25,
                                            backgroundColor: '#fff',
                                            borderRadius: 1,
                                          }}
                                        >
                                          <Typography
                                            variant="body2"
                                            fontWeight={600}
                                          >
                                            {t.title} • {t.company}
                                          </Typography>
                                          <Typography
                                            variant="caption"
                                            color="text.secondary"
                                          >
                                            {t.start} - {t.end} (
                                            {t.duration_months} mo)
                                          </Typography>
                                        </Box>
                                      ))}
                                    </Box>
                                  )}
                                </Box>
                              </Box>
                            </Box>
                          </Box>
                        ) : (
                          <Box
                            sx={{
                              p: 3,
                              backgroundColor: '#fafafa',
                              borderRadius: 6,
                              textAlign: 'center',
                            }}
                          >
                            <Typography variant="body1" color="text.secondary">
                              Analysis data not available yet. Please wait for
                              processing to complete.
                            </Typography>
                          </Box>
                        )}
                      </Box>
                    </CardContent>
                  </Card>
                ) : (
                  <Box sx={{ textAlign: 'center', py: 8 }}>
                    <Typography
                      variant="h3"
                      color="text.secondary"
                      gutterBottom
                    >
                      Select an upload to view details
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      Choose an upload from the left sidebar to see its analysis
                      results
                    </Typography>
                  </Box>
                )}
                {/* Questions Modal */}
                <Dialog open={questionsOpen} onClose={() => setQuestionsOpen(false)} maxWidth="md" fullWidth>
                  <DialogTitle>Interview Questions</DialogTitle>
                  <DialogContent dividers>
                    {!questionsData[activeResumeId] ? (
                      <Typography variant="body2" color="text.secondary">No questions yet.</Typography>
                    ) : (
                      (() => {
                        const qd = questionsData[activeResumeId]
                        const isArrayShape = Array.isArray(qd)
                        const overview = isArrayShape ? null : qd?.overview
                        const categories = isArrayShape ? (qd || []) : (Array.isArray(qd?.categories) ? qd.categories : [])
                        const behavioral = isArrayShape
                          ? ((qd.find?.(s => s.behavioral)?.behavioral?.questions) || [])
                          : (qd?.behavioral?.questions || [])
                        return (
                          <Box sx={{ display: 'grid', gap: 3 }}>
                            {/* Overview */}
                            {overview && (
                              <Box sx={{ p: 2, backgroundColor: '#fafafa', borderRadius: 2 }}>
                                <Typography variant="body1" fontWeight={700} sx={{ mb: 1 }}>Overview</Typography>
                                {overview.fit_summary && (
                                  <Typography variant="body2" sx={{ mb: 1 }}>{overview.fit_summary}</Typography>
                                )}
                                {Array.isArray(overview.risk_areas) && overview.risk_areas.length > 0 && (
                                  <Box sx={{ mt: 1 }}>
                                    <Typography variant="caption" color="text.secondary">Risk areas</Typography>
                                    <Box sx={{ display: 'grid', gap: .5, mt: .5 }}>
                                      {overview.risk_areas.map((r, i) => (
                                        <Typography key={i} variant="body2">• {r}</Typography>
                                      ))}
                                    </Box>
                                  </Box>
                                )}
                                {overview.recommendation && (
                                  <Box sx={{ mt: 1.5 }}>
                                    <Typography variant="caption" color="text.secondary">Recommendation</Typography>
                                    <Typography variant="body2">{overview.recommendation}</Typography>
                                  </Box>
                                )}
                              </Box>
                            )}

                            {/* Categories */}
                            {categories.map((cat, idx) => (
                              <Box key={idx} sx={{ p: 2, backgroundColor: '#fafafa', borderRadius: 2 }}>
                                <Typography variant="body1" fontWeight={700} sx={{ mb: 1 }}>{cat.name || 'Category'}</Typography>
                                {/* Case A: cat.questions is an array of Qs */}
                                {Array.isArray(cat.questions) && typeof cat.questions[0] === 'object' && cat.questions[0]?.question ? (
                                  <Box sx={{ display: 'grid', gap: 1.5 }}>
                                    {cat.questions.map((q, i) => (
                                      <Box key={i} sx={{ p: 1.5, backgroundColor: '#fff', borderRadius: 1 }}>
                                        <Typography variant="body2" fontWeight={600}>{q.question}</Typography>
                                        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: .5 }}>
                                          {q.difficulty && <Chip label={q.difficulty} size="small" />}
                                          {(q.targets || []).map((t, k) => (<Chip key={k} label={t} size="small" variant="outlined" />))}
                                        </Box>
                                        {q.rationale && (
                                          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: .5 }}>Why: {q.rationale}</Typography>
                                        )}
                                        {Array.isArray(q.expected_signals) && q.expected_signals.length > 0 && (
                                          <Box sx={{ mt: .5 }}>
                                            <Typography variant="caption" color="text.secondary">Expected signals</Typography>
                                            {q.expected_signals.map((s, si) => (
                                              <Typography key={si} variant="body2">• {s}</Typography>
                                            ))}
                                          </Box>
                                        )}
                                        {Array.isArray(q.follow_ups) && q.follow_ups.length > 0 && (
                                          <Box sx={{ mt: .5 }}>
                                            <Typography variant="caption" color="text.secondary">Follow‑ups</Typography>
                                            {q.follow_ups.map((f, fi) => (
                                              <Typography key={fi} variant="body2">• {f}</Typography>
                                            ))}
                                          </Box>
                                        )}
                                      </Box>
                                    ))}
                                  </Box>
                                ) : null}

                                {/* Case B: Project Deep Dives – cat.questions is array of project blocks */}
                                {Array.isArray(cat.questions) && cat.questions.length > 0 && cat.questions[0]?.project_name && (
                                  <Box sx={{ display: 'grid', gap: 2 }}>
                                    {cat.questions.map((proj, pi) => (
                                      <Box key={pi} sx={{ p: 1.5, backgroundColor: '#fff', borderRadius: 1 }}>
                                        <Typography variant="body2" fontWeight={700} sx={{ mb: .5 }}>{proj.project_name}</Typography>
                                        <Box sx={{ display: 'grid', gap: 1 }}>
                                          {(proj.questions || []).map((q, qi) => (
                                            <Box key={qi}>
                                              <Typography variant="body2" fontWeight={600}>{q.question}</Typography>
                                              <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: .25 }}>
                                                {q.angle && <Chip size="small" label={q.angle} />}
                                              </Box>
                                              {q.rationale && <Typography variant="caption" color="text.secondary">Why: {q.rationale}</Typography>}
                                              {Array.isArray(q.expected_signals) && q.expected_signals.length > 0 && (
                                                <Box sx={{ mt: .25 }}>
                                                  {q.expected_signals.map((s, si) => (
                                                    <Typography key={si} variant="body2">• {s}</Typography>
                                                  ))}
                                                </Box>
                                              )}
                                            </Box>
                                          ))}
                                        </Box>
                                      </Box>
                                    ))}
                                  </Box>
                                )}
                              </Box>
                            ))}

                            {/* Behavioral */}
                            {behavioral.length > 0 && (
                              <Box sx={{ p: 2, backgroundColor: '#fafafa', borderRadius: 2 }}>
                                <Typography variant="body1" fontWeight={700} sx={{ mb: 1 }}>Behavioral</Typography>
                                <Box sx={{ display: 'grid', gap: 1 }}>
                                  {behavioral.map((q, i) => (
                                    <Box key={i} sx={{ p: 1.25, backgroundColor: '#fff', borderRadius: 1 }}>
                                      <Typography variant="body2" fontWeight={600}>{q.question}</Typography>
                                      {q.signal && <Typography variant="caption" color="text.secondary">Signal: {q.signal}</Typography>}
                                    </Box>
                                  ))}
                                </Box>
                              </Box>
                            )}
                          </Box>
                        )
                      })()
                    )}
                  </DialogContent>
                  <DialogActions>
                    <Button 
                      onClick={downloadQuestionsPDF} 
                      variant="outlined"
                      disabled={downloadingPDF || !questionsData[activeResumeId]}
                      startIcon={downloadingPDF ? <CircularProgress size={18} /> : <DescriptionIcon />}
                    >
                      {downloadingPDF ? 'Generating PDF...' : 'Download PDF'}
                    </Button>
                    <Button onClick={() => setQuestionsOpen(false)} variant="contained">Close</Button>
                  </DialogActions>
                </Dialog>
              </Box>
            )}
          </Box>
        </Box>
      </Box>
    </ThemeProvider>
  )
}
