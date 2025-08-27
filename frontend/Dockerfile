FROM node:20-slim

WORKDIR /app

COPY package*.json ./

# Install dependencies with legacy peer deps to resolve conflicts
RUN npm install

# Copy source code
COPY . .

# Expose port
EXPOSE 5174

# Start development server
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]


