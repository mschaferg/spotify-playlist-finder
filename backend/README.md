# Spotify Playlist Contact Finder - Backend

A Node.js/Express backend service that helps users find playlist owners' contact information for music promotion outreach.

## Features

- **Spotify Integration**: Search artists and find playlists containing their tracks
- **Contact Discovery**: Ethical research of publicly available contact information
- **Rate Limiting**: Built-in protection against API abuse
- **Security**: Helmet.js security headers and CORS protection
- **Legal Compliance**: Privacy policy and terms of service endpoints

## API Endpoints

### Artist Search
- `GET /api/search/artists?query={artist_name}` - Search for artists on Spotify
- `GET /api/artists/{artistId}/top-tracks` - Get an artist's top tracks

### Playlist Discovery
- `GET /api/search/playlists?trackName={track}&artistName={artist}` - Find playlists containing a track
- `GET /api/playlists/{playlistId}/verify-track?trackId={trackId}` - Verify if a playlist contains a specific track

### Contact Discovery
- `POST /api/discover-contacts` - Research contact information for playlist owners
  ```json
  {
    "playlistOwners": [
      {
        "id": "spotify_user_id",
        "display_name": "User Display Name",
        "external_urls": {
          "spotify": "https://open.spotify.com/user/..."
        }
      }
    ]
  }
  ```

### Utility Endpoints
- `GET /api/health` - Health check
- `GET /api/privacy-policy` - Privacy policy
- `GET /api/terms-of-service` - Terms of service

## Setup Instructions

### Prerequisites
- Node.js 16+ and npm
- Spotify Developer Account with Client ID and Secret

### Installation

1. **Clone and install dependencies:**
   ```bash
   cd backend
   npm install
   ```

2. **Environment Configuration:**
   ```bash
   cp .env.example .env
   ```
   
   Edit `.env` with your credentials:
   ```env
   SPOTIFY_CLIENT_ID=your_spotify_client_id
   SPOTIFY_CLIENT_SECRET=your_spotify_client_secret
   PORT=5000
   NODE_ENV=development
   FRONTEND_URL=http://localhost:3000
   ```

3. **Get Spotify Credentials:**
   - Go to [Spotify Developer Dashboard](https://developer.spotify.com/dashboard)
   - Create a new app
   - Copy Client ID and Client Secret to your `.env` file

4. **Start the server:**
   ```bash
   # Development mode (with auto-restart)
   npm run dev
   
   # Production mode
   npm start
   ```

The server will start on `http://localhost:5000`

## Project Structure

```
backend/
├── server.js              # Main Express server
├── services/
│   └── contactDiscovery.js # Contact research service
├── package.json           # Dependencies and scripts
├── .env.example          # Environment variables template
└── README.md             # This file
```

## Contact Discovery Service

The contact discovery service (`services/contactDiscovery.js`) implements ethical research methods:

- **Rate Limiting**: Respects platform rate limits
- **Public Data Only**: Only searches publicly available information
- **Respectful Delays**: Adds delays between requests
- **Error Handling**: Graceful failure handling
- **Resource Cleanup**: Proper browser instance management

### Current Implementation Status

- ✅ Spotify API integration
- ✅ Basic contact discovery framework
- ✅ Rate limiting and security
- ⚠️ Social media research (placeholder implementation)
- ⚠️ Email discovery (placeholder implementation)

## Security Features

- **Helmet.js**: Security headers
- **CORS**: Cross-origin request protection
- **Rate Limiting**: API abuse prevention
- **Input Validation**: Request parameter validation
- **Error Handling**: Secure error responses

## Legal and Ethical Considerations

This application is designed with privacy and ethics in mind:

- Only accesses publicly available information
- Respects platform terms of service
- Includes clear disclaimers and privacy policy
- Implements rate limiting to prevent abuse
- Provides terms of service for users

## Development

### Adding New Social Media Platforms

To add support for a new platform:

1. Update `ContactDiscoveryService` in `services/contactDiscovery.js`
2. Add platform-specific search queries
3. Implement platform-specific profile verification
4. Add rate limiting configuration
5. Update API documentation

### Testing

```bash
# Test the health endpoint
curl http://localhost:5000/api/health

# Test artist search
curl "http://localhost:5000/api/search/artists?query=Taylor%20Swift"
```

## Environment Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `SPOTIFY_CLIENT_ID` | Spotify app client ID | Yes |
| `SPOTIFY_CLIENT_SECRET` | Spotify app client secret | Yes |
| `PORT` | Server port (default: 5000) | No |
| `NODE_ENV` | Environment (development/production) | No |
| `FRONTEND_URL` | Frontend URL for CORS | No |

## Error Handling

The API returns consistent error responses:

```json
{
  "error": "Error message description"
}
```

Common HTTP status codes:
- `400`: Bad Request (missing parameters)
- `401`: Unauthorized (invalid Spotify credentials)
- `429`: Too Many Requests (rate limit exceeded)
- `500`: Internal Server Error

## Contributing

1. Follow existing code style and patterns
2. Add proper error handling for new endpoints
3. Update documentation for API changes
4. Respect rate limits and ethical guidelines
5. Test thoroughly before submitting changes

## License

This project is for educational and legitimate music promotion purposes only. Users must comply with all applicable laws and platform terms of service.
