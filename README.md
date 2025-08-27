# Resume Helper

A comprehensive resume parsing and analysis system with AI-powered insights and interview question generation.

## 🚀 Features

- **Resume Parsing**: Extract and analyze resume content from PDF, DOCX, and TXT files
- **AI Analysis**: OpenAI-powered resume analysis with skill matching and gap identification
- **Interview Questions**: Generate relevant interview questions based on resume and job description
- **Multi-format Support**: Handles PDF, DOCX, and plain text files
- **Docker Deployment**: Containerized application with PostgreSQL database
- **Authentication**: Integrated with Auth-Builder for secure user management

## 🏗️ Architecture

- **Frontend**: React.js with Material-UI components
- **Backend**: Node.js Express server
- **AI Service**: Python-based unified API with CrewAI integration
- **Database**: PostgreSQL with connection pooling
- **Containerization**: Docker Compose for easy deployment

## 📋 Prerequisites

- Docker and Docker Compose
- Node.js 18+ (for local development)
- Python 3.8+ (for local development)
- OpenAI API key
- PostgreSQL (if running locally)

## 🚀 Quick Start

### 1. Clone the Repository

```bash
git clone https://github.com/sayyedasif444/ResumeParser.git
cd ResumeParser
```

### 2. Environment Configuration

```bash
# Copy the example environment file
cp env.example env.production

# Edit env.production with your actual values
nano env.production
```

**Required Environment Variables:**
- `OPENAI_API_KEY`: Your OpenAI API key
- `POSTGRES_PASSWORD`: Secure database password
- `DEFAULT_SMTP_PASS`: SMTP password for email functionality
- `CREW_API_KEY`: CrewAI API key (optional)

### 3. Start the Application

```bash
# Start all services
docker-compose up -d

# View logs
docker-compose logs -f
```

### 4. Access the Application

- **Frontend**: http://localhost:5174
- **Backend API**: http://localhost:5002
- **Unified API**: http://localhost:5010
- **Database**: localhost:5434

## 🔧 Development

### Local Development Setup

```bash
# Backend
cd backend
npm install
npm run dev

# Frontend
cd frontend
npm install
npm run dev

# Python API
cd unified_api
pip install -r requirements.txt
python main.py
```

### Database Migrations

```bash
# Connect to database
docker-compose exec db psql -U postgres -d resume_helper

# Run SQL scripts
\i init.sql
```

## 🛡️ Security

### Environment Variables
- **Never commit** `env.production` or any `.env` files
- Use `env.example` as a template
- Rotate API keys and passwords regularly

### Sensitive Data Protection
- All credentials are stored in environment variables
- Database connections use SSL in production
- API keys are never hardcoded in source code

### Authentication
- JWT-based authentication via Auth-Builder
- Token validation on all protected endpoints
- CORS configuration for production domains

## 📁 Project Structure

```
Resume-Helper/
├── backend/                 # Node.js Express server
├── frontend/               # React.js frontend application
├── unified_api/            # Python AI analysis service
├── docker-compose.yml      # Docker orchestration
├── .gitignore             # Git ignore rules
├── env.example            # Environment template
└── README.md              # This file
```

## 🔍 API Endpoints

### Resume Analysis
- `POST /api/analyze` - Analyze resume files
- `GET /api/analysis/:id` - Get analysis results
- `POST /api/questions` - Generate interview questions

### Authentication
- `POST /api/auth/login` - User login
- `GET /api/auth/validate` - Validate token
- `POST /api/auth/refresh` - Refresh token

## 🐛 Troubleshooting

### Common Issues

1. **Database Connection Failed**
   - Check PostgreSQL container is running
   - Verify environment variables
   - Check network connectivity

2. **OpenAI API Errors**
   - Verify `OPENAI_API_KEY` is set correctly
   - Check API key permissions and quotas

3. **File Upload Issues**
   - Check file size limits
   - Verify supported file formats
   - Check disk space

### Logs and Debugging

```bash
# View all logs
docker-compose logs

# View specific service logs
docker-compose logs backend
docker-compose logs unified-api

# Follow logs in real-time
docker-compose logs -f
```

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## 📄 License

This project is licensed under the MIT License - see the LICENSE file for details.

## 🆘 Support

For support and questions:
- Create an issue on GitHub
- Check the troubleshooting section
- Review the API documentation

## 🔄 Updates

- **v1.0.0**: Initial release with core functionality
- **v1.1.0**: Added interview question generation
- **v1.2.0**: Enhanced AI analysis and skill matching

---

**⚠️ Security Note**: Always keep your environment variables secure and never commit them to version control. Use the provided `env.example` template and follow security best practices.
