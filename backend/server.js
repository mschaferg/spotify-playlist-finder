const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const axios = require('axios');
const { cache, cacheKeys } = require('./utils/cache');
const { spotifyRateLimiter } = require('./utils/rateLimiter');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5000;

// Security middleware
app.use(helmet());
app.use(cors({
  origin: ['http://localhost:3000', 'http://localhost:3001', 'http://localhost:5001', 'null'], // Allow file:// origins (null)
  credentials: true
}));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  message: 'Too many requests from this IP, please try again later.'
});
app.use('/api/', limiter);

// Body parsing middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Spotify API configuration
const SPOTIFY_CLIENT_ID = process.env.SPOTIFY_CLIENT_ID;
const SPOTIFY_CLIENT_SECRET = process.env.SPOTIFY_CLIENT_SECRET;
let spotifyAccessToken = null;
let tokenExpirationTime = null;

// Get Spotify access token using client credentials flow
async function getSpotifyAccessToken() {
  if (spotifyAccessToken && tokenExpirationTime && Date.now() < tokenExpirationTime) {
    return spotifyAccessToken;
  }

  try {
    const response = await axios.post('https://accounts.spotify.com/api/token', 
      'grant_type=client_credentials',
      {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Authorization': `Basic ${Buffer.from(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`).toString('base64')}`
        }
      }
    );

    spotifyAccessToken = response.data.access_token;
    tokenExpirationTime = Date.now() + (response.data.expires_in * 1000) - 60000; // Refresh 1 minute early
    
    return spotifyAccessToken;
  } catch (error) {
    console.error('Error getting Spotify access token:', error.response?.data || error.message);
    throw new Error('Failed to authenticate with Spotify');
  }
}

// Search for artists on Spotify
app.get('/api/search/artists', async (req, res) => {
  try {
    const { query } = req.query;
    
    if (!query) {
      return res.status(400).json({ error: 'Query parameter is required' });
    }

    // Check cache first
    const cacheKey = cacheKeys.artist(query);
    const cachedResult = cache.get(cacheKey);
    if (cachedResult) {
      console.log(`Cache hit for artist search: ${query}`);
      return res.json({ ...cachedResult, cached: true });
    }

    // Check if we have Spotify credentials
    if (!SPOTIFY_CLIENT_ID || !SPOTIFY_CLIENT_SECRET) {
      // Return demo data when credentials are not available
      const demoArtists = [
        {
          id: 'demo_artist_1',
          name: query,
          popularity: 95,
          followers: 50000000,
          genres: ['pop', 'country'],
          images: [{ url: 'https://via.placeholder.com/300x300?text=' + encodeURIComponent(query) }],
          external_urls: { spotify: 'https://open.spotify.com/artist/demo_artist_1' }
        },
        {
          id: 'demo_artist_2',
          name: query + ' (Demo Artist 2)',
          popularity: 85,
          followers: 25000000,
          genres: ['pop', 'rock'],
          images: [{ url: 'https://via.placeholder.com/300x300?text=Demo+Artist+2' }],
          external_urls: { spotify: 'https://open.spotify.com/artist/demo_artist_2' }
        }
      ];

      return res.json({
        artists: demoArtists,
        demo: true,
        message: 'Demo mode - using mock data. Configure Spotify credentials for real data.'
      });
    }

    const token = await getSpotifyAccessToken();
    
    const response = await axios.get('https://api.spotify.com/v1/search', {
      headers: {
        'Authorization': `Bearer ${token}`
      },
      params: {
        q: query,
        type: 'artist',
        limit: 20
      }
    });

    const result = {
      artists: response.data.artists.items.map(artist => ({
        id: artist.id,
        name: artist.name,
        popularity: artist.popularity,
        followers: artist.followers.total,
        genres: artist.genres,
        images: artist.images,
        external_urls: artist.external_urls
      }))
    };

    // Cache the result for 1 hour
    cache.set(cacheKey, result, 3600);
    console.log(`Cached artist search result for: ${query}`);

    res.json(result);

  } catch (error) {
    console.error('Error searching artists:', error.response?.data || error.message);
    res.status(500).json({ error: 'Failed to search artists' });
  }
});

// Get artist's top tracks
app.get('/api/artists/:artistId/top-tracks', async (req, res) => {
  try {
    const { artistId } = req.params;
    
    // Check cache first
    const cacheKey = cacheKeys.topTracks(artistId);
    const cachedResult = cache.get(cacheKey);
    if (cachedResult) {
      console.log(`Cache hit for top tracks: ${artistId}`);
      return res.json({ ...cachedResult, cached: true });
    }
    
    // Check if we have Spotify credentials
    if (!SPOTIFY_CLIENT_ID || !SPOTIFY_CLIENT_SECRET) {
      // Return demo data when credentials are not available
      const demoTracks = [
        {
          id: 'demo_track_1',
          name: 'Hit Song #1',
          popularity: 95,
          preview_url: null,
          external_urls: { spotify: 'https://open.spotify.com/track/demo_track_1' }
        },
        {
          id: 'demo_track_2',
          name: 'Popular Track #2',
          popularity: 88,
          preview_url: null,
          external_urls: { spotify: 'https://open.spotify.com/track/demo_track_2' }
        },
        {
          id: 'demo_track_3',
          name: 'Chart Topper #3',
          popularity: 92,
          preview_url: null,
          external_urls: { spotify: 'https://open.spotify.com/track/demo_track_3' }
        }
      ];

      return res.json({
        tracks: demoTracks,
        demo: true,
        message: 'Demo mode - using mock data. Configure Spotify credentials for real data.'
      });
    }

    const token = await getSpotifyAccessToken();
    
    const response = await axios.get(`https://api.spotify.com/v1/artists/${artistId}/top-tracks`, {
      headers: {
        'Authorization': `Bearer ${token}`
      },
      params: {
        market: 'US'
      }
    });

    const result = {
      tracks: response.data.tracks.map(track => ({
        id: track.id,
        name: track.name,
        popularity: track.popularity,
        preview_url: track.preview_url,
        external_urls: track.external_urls
      }))
    };

    // Cache the result for 1 hour
    cache.set(cacheKey, result, 3600);
    console.log(`Cached top tracks for artist: ${artistId}`);

    res.json(result);

  } catch (error) {
    console.error('Error getting top tracks:', error.response?.data || error.message);
    res.status(500).json({ error: 'Failed to get artist top tracks' });
  }
});

// Search for playlists containing tracks by a specific artist
app.get('/api/search/playlists', async (req, res) => {
  try {
    const { trackName, artistName, artistId } = req.query;
    
    if (!trackName || !artistName) {
      return res.status(400).json({ error: 'trackName and artistName parameters are required' });
    }

    // Check if we have Spotify credentials
    if (!SPOTIFY_CLIENT_ID || !SPOTIFY_CLIENT_SECRET) {
      // Return demo data when credentials are not available
      const demoPlaylists = [
        {
          id: 'demo_playlist_1',
          name: `Best of ${artistName}`,
          description: `A curated playlist featuring ${trackName} and other hits`,
          owner: {
            id: 'musiclover123',
            display_name: 'Music Lover',
            external_urls: { spotify: 'https://open.spotify.com/user/musiclover123' }
          },
          public: true,
          collaborative: false,
          followers: 15420,
          tracks: 47,
          external_urls: { spotify: 'https://open.spotify.com/playlist/demo_playlist_1' },
          images: [{ url: 'https://via.placeholder.com/300x300?text=Best+Playlist' }],
          artistTrackCount: 3,
          verified: true
        },
        {
          id: 'demo_playlist_2',
          name: 'Pop Hits 2024',
          description: 'The biggest pop hits including your favorite tracks',
          owner: {
            id: 'popfan456',
            display_name: 'Pop Music Fan',
            external_urls: { spotify: 'https://open.spotify.com/user/popfan456' }
          },
          public: true,
          collaborative: false,
          followers: 8932,
          tracks: 73,
          external_urls: { spotify: 'https://open.spotify.com/playlist/demo_playlist_2' },
          images: [{ url: 'https://via.placeholder.com/300x300?text=Pop+Hits' }],
          artistTrackCount: 2,
          verified: true
        }
      ];

      return res.json({
        playlists: demoPlaylists,
        demo: true,
        message: 'Demo mode - using mock data. Configure Spotify credentials for real data.'
      });
    }

    const token = await getSpotifyAccessToken();
    
    // Multiple search strategies to find more playlists
    const searchQueries = [
      `"${trackName}" "${artistName}"`,
      `${trackName} ${artistName}`,
      `"${artistName}"`,
      `${artistName}`,
      trackName,
      // Additional search strategies for better coverage
      `"${trackName}"`,
      `${artistName} music`,
      `${artistName} songs`,
      `playlist ${artistName}`,
      // Try searching for common playlist naming patterns
      `test playlist`,
      `${artistName.split(' ')[0]}`, // First name only
      `${artistName.split(' ').pop()}` // Last name only
    ];
    
    let allCandidatePlaylists = [];
    
    // Try multiple search queries to cast a wider net
    for (const searchQuery of searchQueries) {
      try {
        const response = await axios.get('https://api.spotify.com/v1/search', {
          headers: {
            'Authorization': `Bearer ${token}`
          },
          params: {
            q: searchQuery,
            type: 'playlist',
            limit: 50
          }
        });

        const playlists = response.data.playlists.items
          .filter(playlist => playlist && playlist.owner && playlist.id);
        
        allCandidatePlaylists = [...allCandidatePlaylists, ...playlists];
        
        // Add small delay between searches to respect rate limits
        await new Promise(resolve => setTimeout(resolve, 100));
        
      } catch (error) {
        console.error(`Error with search query "${searchQuery}":`, error.message);
        continue;
      }
    }

    // Remove duplicates based on playlist ID
    const uniquePlaylists = allCandidatePlaylists.filter((playlist, index, self) => 
      index === self.findIndex(p => p.id === playlist.id)
    );

    console.log(`Found ${uniquePlaylists.length} unique candidate playlists for ${artistName}`);

    // Now verify which playlists actually contain tracks by the specified artist
    const verifiedPlaylists = [];
    
    // Increase the number of playlists we verify to catch more results
    for (const playlist of uniquePlaylists.slice(0, 40)) {
      try {
        const verification = await verifyPlaylistContainsArtist(playlist.id, artistName, artistId, token);
        if (verification.containsArtist) {
          verifiedPlaylists.push({
            id: playlist.id,
            name: playlist.name || 'Untitled Playlist',
            description: playlist.description || '',
            owner: {
              id: playlist.owner.id,
              display_name: playlist.owner.display_name || playlist.owner.id,
              external_urls: playlist.owner.external_urls || {}
            },
            public: playlist.public,
            collaborative: playlist.collaborative,
            followers: playlist.followers?.total || 0,
            tracks: playlist.tracks?.total || 0,
            external_urls: playlist.external_urls || {},
            images: playlist.images || [],
            artistTrackCount: verification.artistTrackCount,
            verified: true,
            searchQuery: 'legacy-search' // Track which query found this playlist
          });
        }
      } catch (error) {
        console.error(`Error verifying playlist ${playlist.id}:`, error.message);
        // Continue with other playlists even if one fails
      }
    }

    console.log(`Verified ${verifiedPlaylists.length} playlists containing ${artistName}'s music`);

    res.json({ 
      playlists: verifiedPlaylists,
      searchStats: {
        candidatesFound: uniquePlaylists.length,
        verified: verifiedPlaylists.length,
        searchQueries: searchQueries.length
      }
    });

  } catch (error) {
    console.error('Error searching playlists:', error.response?.data || error.message);
    res.status(500).json({ error: 'Failed to search playlists' });
  }
});

// Helper function to verify if a playlist contains tracks by a specific artist
async function verifyPlaylistContainsArtist(playlistId, artistName, artistId, token) {
  try {
    let offset = 0;
    const limit = 100;
    let artistTrackCount = 0;
    let hasMore = true;

    while (hasMore && offset < 500) { // Limit to first 500 tracks to avoid excessive API calls
      const response = await axios.get(`https://api.spotify.com/v1/playlists/${playlistId}/tracks`, {
        headers: {
          'Authorization': `Bearer ${token}`
        },
        params: {
          offset,
          limit,
          fields: 'items(track(id,name,artists(id,name))),next,total'
        }
      });

      const tracks = response.data.items;
      
      // Check each track for the specified artist
      for (const item of tracks) {
        if (item.track && item.track.artists) {
        const hasArtist = item.track.artists.some(artist => {
          // Match by ID if available, otherwise by name (case-insensitive)
          if (artistId && artist.id === artistId) {
            return true;
          }
          // Add null checks for artist.name and artistName
          if (!artist.name || !artistName) {
            return false;
          }
          
          // More precise name matching - exact match or very close match
          const artistNameLower = artist.name.toLowerCase().trim();
          const searchNameLower = artistName.toLowerCase().trim();
          
          // Exact match
          if (artistNameLower === searchNameLower) {
            return true;
          }
          
          // Check if the search name is contained in the artist name (but not vice versa)
          // This handles cases like searching "Taylor Swift" and finding "Taylor Swift feat. Someone"
          if (artistNameLower.includes(searchNameLower)) {
            return true;
          }
          
          // Check for very similar names (allowing for small differences like "feat.", "&", etc.)
          const cleanArtistName = artistNameLower.replace(/[^\w\s]/g, '').replace(/\s+/g, ' ').trim();
          const cleanSearchName = searchNameLower.replace(/[^\w\s]/g, '').replace(/\s+/g, ' ').trim();
          
          if (cleanArtistName === cleanSearchName) {
            return true;
          }
          
          return false;
        });
          
          if (hasArtist) {
            artistTrackCount++;
          }
        }
      }

      hasMore = response.data.next !== null && tracks.length === limit;
      offset += limit;
    }

    return {
      containsArtist: artistTrackCount > 0,
      artistTrackCount
    };

  } catch (error) {
    console.error(`Error verifying playlist ${playlistId}:`, error.message);
    return {
      containsArtist: false,
      artistTrackCount: 0
    };
  }
}

// Direct playlist lookup endpoint - useful for testing specific playlists
app.get('/api/playlists/:playlistId/details', async (req, res) => {
  try {
    const { playlistId } = req.params;
    
    if (!SPOTIFY_CLIENT_ID || !SPOTIFY_CLIENT_SECRET) {
      return res.status(400).json({ error: 'Spotify credentials not configured' });
    }

    const token = await getSpotifyAccessToken();
    
    // Get playlist details
    const playlistResponse = await axios.get(`https://api.spotify.com/v1/playlists/${playlistId}`, {
      headers: {
        'Authorization': `Bearer ${token}`
      },
      params: {
        fields: 'id,name,description,public,collaborative,followers,tracks,owner,external_urls,images'
      }
    });

    const playlist = playlistResponse.data;
    
    // Get first 100 tracks to show what's in the playlist
    const tracksResponse = await axios.get(`https://api.spotify.com/v1/playlists/${playlistId}/tracks`, {
      headers: {
        'Authorization': `Bearer ${token}`
      },
      params: {
        limit: 100,
        fields: 'items(track(id,name,artists(id,name),popularity)),total'
      }
    });

    const tracks = tracksResponse.data.items
      .filter(item => item.track)
      .map(item => ({
        id: item.track.id,
        name: item.track.name,
        artists: item.track.artists.map(artist => ({
          id: artist.id,
          name: artist.name
        })),
        popularity: item.track.popularity
      }));

    res.json({
      playlist: {
        id: playlist.id,
        name: playlist.name,
        description: playlist.description,
        public: playlist.public,
        collaborative: playlist.collaborative,
        followers: playlist.followers?.total || 0,
        totalTracks: playlist.tracks?.total || 0,
        owner: {
          id: playlist.owner.id,
          display_name: playlist.owner.display_name || playlist.owner.id,
          external_urls: playlist.owner.external_urls
        },
        external_urls: playlist.external_urls,
        images: playlist.images
      },
      tracks: tracks,
      tracksShown: tracks.length,
      totalTracks: tracksResponse.data.total,
      searchability: {
        isPublic: playlist.public,
        hasDescription: !!playlist.description,
        trackCount: tracksResponse.data.total,
        note: playlist.public ? 
          'This playlist is public and should be discoverable in searches' : 
          'This playlist is private and will not appear in public searches'
      }
    });

  } catch (error) {
    if (error.response?.status === 404) {
      return res.status(404).json({ error: 'Playlist not found or not accessible' });
    }
    console.error('Error getting playlist details:', error.response?.data || error.message);
    res.status(500).json({ error: 'Failed to get playlist details' });
  }
});

// Get playlist details and verify if it contains the specified track
app.get('/api/playlists/:playlistId/verify-track', async (req, res) => {
  try {
    const { playlistId } = req.params;
    const { trackId } = req.query;
    
    if (!trackId) {
      return res.status(400).json({ error: 'trackId parameter is required' });
    }

    const token = await getSpotifyAccessToken();
    
    // Get playlist tracks
    const response = await axios.get(`https://api.spotify.com/v1/playlists/${playlistId}/tracks`, {
      headers: {
        'Authorization': `Bearer ${token}`
      },
      params: {
        limit: 50,
        fields: 'items(track(id,name,artists(name))),next,total'
      }
    });

    let containsTrack = false;
    let allTracks = response.data.items;
    
    // Check if track is in the current batch
    containsTrack = allTracks.some(item => 
      item.track && item.track.id === trackId
    );

    // If not found and there are more tracks, continue searching
    let nextUrl = response.data.next;
    while (!containsTrack && nextUrl) {
      const nextResponse = await axios.get(nextUrl, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      
      const nextTracks = nextResponse.data.items;
      containsTrack = nextTracks.some(item => 
        item.track && item.track.id === trackId
      );
      
      allTracks = [...allTracks, ...nextTracks];
      nextUrl = nextResponse.data.next;
    }

    res.json({
      containsTrack,
      totalTracks: response.data.total,
      tracksChecked: allTracks.length
    });

  } catch (error) {
    console.error('Error verifying track in playlist:', error.response?.data || error.message);
    res.status(500).json({ error: 'Failed to verify track in playlist' });
  }
});

// Optimized batch playlist search endpoint
app.post('/api/search/playlists-batch', async (req, res) => {
  try {
    const { artistId, artistName, tracks } = req.body;
    
    if (!artistId || !artistName || !tracks || !Array.isArray(tracks)) {
      return res.status(400).json({ 
        error: 'artistId, artistName, and tracks array are required' 
      });
    }

    // Check if we have Spotify credentials
    if (!SPOTIFY_CLIENT_ID || !SPOTIFY_CLIENT_SECRET) {
      // Return demo data when credentials are not available
      const demoPlaylists = tracks.flatMap((track, index) => [
        {
          id: `demo_playlist_${index}_1`,
          name: `Best of ${artistName} - ${track.name}`,
          description: `A curated playlist featuring ${track.name} and other hits`,
          owner: {
            id: `musiclover${index}`,
            display_name: `Music Lover ${index + 1}`,
            external_urls: { spotify: `https://open.spotify.com/user/musiclover${index}` }
          },
          public: true,
          collaborative: false,
          followers: Math.floor(Math.random() * 50000) + 5000,
          tracks: Math.floor(Math.random() * 100) + 20,
          external_urls: { spotify: `https://open.spotify.com/playlist/demo_playlist_${index}_1` },
          images: [{ url: 'https://via.placeholder.com/300x300?text=Best+Playlist' }],
          artistTrackCount: Math.floor(Math.random() * 5) + 1,
          verified: true,
          sourceTrack: track.name
        }
      ]);

      return res.json({
        playlists: demoPlaylists.slice(0, 10), // Limit demo results
        demo: true,
        message: 'Demo mode - using mock data. Configure Spotify credentials for real data.',
        searchStats: {
          tracksSearched: tracks.length,
          playlistsFound: demoPlaylists.length,
          cacheHits: 0,
          apiCalls: 0
        }
      });
    }

    const token = await getSpotifyAccessToken();
    let allPlaylists = [];
    let cacheHits = 0;
    let apiCalls = 0;
    
    console.log(`Starting batch playlist search for ${artistName} with ${tracks.length} tracks`);

    // Process tracks in parallel with rate limiting
    const searchFunctions = tracks.slice(0, 5).map(track => async () => {
      const cacheKey = cacheKeys.playlistSearch(track.name, artistName);
      const cachedResult = cache.get(cacheKey);
      
      if (cachedResult) {
        console.log(`Cache hit for playlist search: ${track.name} by ${artistName}`);
        cacheHits++;
        return cachedResult.map(playlist => ({ ...playlist, sourceTrack: track.name }));
      }

      try {
        // Use multiple search strategies for better coverage
        const searchQueries = [
          `"${track.name}" "${artistName}"`,
          `${track.name} ${artistName}`,
          `"${artistName}"`,
          `${artistName}`,
          // Add more diverse search strategies
          `"${track.name}"`,
          `${track.name}`,
          // Try searching for playlist names that might contain the track
          `christmas ${artistName}`, // For seasonal tracks
          `holiday ${artistName}`,
          // Try searching for common playlist patterns
          `indie ${artistName}`,
          `folk ${artistName}`,
          `acoustic ${artistName}`,
          // Try searching by genre or mood
          `chill ${artistName}`,
          `winter ${artistName}`,
          // Try partial artist name searches
          `${artistName.split(' ')[0]}`, // First name only
          `${artistName.split(' ').pop()}` // Last name only
        ];
        
        let allCandidatePlaylists = [];
        
        // Try multiple search queries for this track
        for (const searchQuery of searchQueries.slice(0, 2)) { // Limit to 2 queries per track to manage API calls
          try {
            apiCalls++;
            const response = await axios.get('https://api.spotify.com/v1/search', {
              headers: {
                'Authorization': `Bearer ${token}`
              },
              params: {
                q: searchQuery,
                type: 'playlist',
                limit: 30
              }
            });

            const playlists = response.data.playlists.items
              .filter(playlist => playlist && playlist.owner && playlist.id);
            
            allCandidatePlaylists = [...allCandidatePlaylists, ...playlists];
            
            // Small delay between searches
            await new Promise(resolve => setTimeout(resolve, 50));
            
          } catch (searchError) {
            console.error(`Error with search query "${searchQuery}" for track ${track.name}:`, searchError.message);
            continue;
          }
        }

        // Remove duplicates and limit candidates
        const candidatePlaylists = allCandidatePlaylists
          .filter((playlist, index, self) => index === self.findIndex(p => p.id === playlist.id))
          .slice(0, 15); // Increased from 10 to 15 for better coverage

        // Verify playlists in parallel with rate limiting
        const verificationFunctions = candidatePlaylists.map(playlist => async () => {
          const verificationCacheKey = cacheKeys.playlistVerification(playlist.id, artistId);
          const cachedVerification = cache.get(verificationCacheKey);
          
          if (cachedVerification) {
            return cachedVerification.containsArtist ? {
              playlist,
              verification: cachedVerification
            } : null;
          }

          apiCalls++;
          const verification = await verifyPlaylistContainsArtistOptimized(
            playlist.id, 
            artistName, 
            artistId, 
            token
          );
          
          // Cache verification result for 30 minutes
          cache.set(verificationCacheKey, verification, 1800);
          
          return verification.containsArtist ? { playlist, verification } : null;
        });

        const { results: verificationResults } = await spotifyRateLimiter.executeParallel(
          verificationFunctions, 
          3 // Max 3 concurrent verifications per track
        );

        const verifiedPlaylists = verificationResults
          .filter(result => result !== null)
          .map(({ playlist, verification }) => ({
            id: playlist.id,
            name: playlist.name || 'Untitled Playlist',
            description: playlist.description || '',
            owner: {
              id: playlist.owner.id,
              display_name: playlist.owner.display_name || playlist.owner.id,
              external_urls: playlist.owner.external_urls || {}
            },
            public: playlist.public,
            collaborative: playlist.collaborative,
            followers: playlist.followers?.total || 0,
            tracks: playlist.tracks?.total || 0,
            external_urls: playlist.external_urls || {},
            images: playlist.images || [],
            artistTrackCount: verification.artistTrackCount,
            verified: true,
            sourceTrack: track.name
          }));

        // Cache the search result for 15 minutes
        cache.set(cacheKey, verifiedPlaylists, 900);
        
        return verifiedPlaylists;

      } catch (error) {
        console.error(`Error searching playlists for ${track.name}:`, error.message);
        return [];
      }
    });

    // Execute all track searches in parallel
    const { results: searchResults } = await spotifyRateLimiter.executeParallel(searchFunctions, 2);
    
    // Flatten and deduplicate results
    allPlaylists = searchResults.flat();
    const uniquePlaylists = allPlaylists.filter((playlist, index, self) => 
      index === self.findIndex(p => p.id === playlist.id)
    );

    // Sort by follower count and artist track count
    uniquePlaylists.sort((a, b) => {
      const scoreA = (a.followers || 0) + (a.artistTrackCount || 0) * 1000;
      const scoreB = (b.followers || 0) + (b.artistTrackCount || 0) * 1000;
      return scoreB - scoreA;
    });

    console.log(`Batch search completed: ${uniquePlaylists.length} playlists found, ${cacheHits} cache hits, ${apiCalls} API calls`);

    res.json({ 
      playlists: uniquePlaylists.slice(0, 50), // Limit to top 50 results
      searchStats: {
        tracksSearched: tracks.length,
        playlistsFound: uniquePlaylists.length,
        cacheHits,
        apiCalls,
        processingTime: Date.now()
      }
    });

  } catch (error) {
    console.error('Error in batch playlist search:', error.response?.data || error.message);
    res.status(500).json({ error: 'Failed to search playlists' });
  }
});

// Optimized playlist verification function
async function verifyPlaylistContainsArtistOptimized(playlistId, artistName, artistId, token) {
  try {
    let artistTrackCount = 0;
    let offset = 0;
    const limit = 100;
    let hasMore = true;
    let checkedTracks = 0;
    const maxTracksToCheck = 500; // Increased back to 500 to match working function

    while (hasMore && offset < maxTracksToCheck) {
      const response = await axios.get(`https://api.spotify.com/v1/playlists/${playlistId}/tracks`, {
        headers: {
          'Authorization': `Bearer ${token}`
        },
        params: {
          offset,
          limit,
          fields: 'items(track(id,name,artists(id,name))),next,total' // Added id,name to track fields for better debugging
        }
      });

      const tracks = response.data.items;
      checkedTracks += tracks.length;
      
      // Check each track for the specified artist
      for (const item of tracks) {
        if (item.track && item.track.artists) {
          const hasArtist = item.track.artists.some(artist => {
            // Match by ID if available (most reliable)
            if (artistId && artist.id === artistId) {
              return true;
            }
            
            // Add null checks for artist.name and artistName
            if (!artist.name || !artistName) {
              return false;
            }
            
            // More precise name matching - exact match or very close match
            const artistNameLower = artist.name.toLowerCase().trim();
            const searchNameLower = artistName.toLowerCase().trim();
            
            // Exact match
            if (artistNameLower === searchNameLower) {
              return true;
            }
            
            // Check if the search name is contained in the artist name (but not vice versa)
            // This handles cases like searching "Taylor Swift" and finding "Taylor Swift feat. Someone"
            if (artistNameLower.includes(searchNameLower)) {
              return true;
            }
            
            // Check for very similar names (allowing for small differences like "feat.", "&", etc.)
            const cleanArtistName = artistNameLower.replace(/[^\w\s]/g, '').replace(/\s+/g, ' ').trim();
            const cleanSearchName = searchNameLower.replace(/[^\w\s]/g, '').replace(/\s+/g, ' ').trim();
            
            if (cleanArtistName === cleanSearchName) {
              return true;
            }
            
            return false;
          });
          
          if (hasArtist) {
            artistTrackCount++;
            // Remove early termination to ensure we find all matches
            // This helps with accurate counting and debugging
          }
        }
      }

      hasMore = response.data.next !== null && tracks.length === limit;
      offset += limit;
    }

    return {
      containsArtist: artistTrackCount > 0,
      artistTrackCount,
      tracksChecked: checkedTracks
    };

  } catch (error) {
    console.error(`Error verifying playlist ${playlistId}:`, error.message);
    return {
      containsArtist: false,
      artistTrackCount: 0,
      tracksChecked: 0
    };
  }
}

// Cache statistics endpoint
app.get('/api/cache/stats', (req, res) => {
  const stats = cache.getStats();
  const rateLimiterStatus = spotifyRateLimiter.getStatus();
  
  res.json({
    cache: stats,
    rateLimiter: rateLimiterStatus,
    timestamp: new Date().toISOString()
  });
});

// Clear cache endpoint
app.delete('/api/cache/clear', (req, res) => {
  try {
    const { type, artistName, trackName } = req.query;
    
    if (type === 'all') {
      // Clear entire cache
      cache.clear();
      console.log('Entire cache cleared');
      res.json({ 
        message: 'Entire cache cleared successfully',
        timestamp: new Date().toISOString()
      });
    } else if (type === 'artist' && artistName) {
      // Clear cache for specific artist
      const artistKey = cacheKeys.artist(artistName);
      cache.delete(artistKey);
      
      // Also clear related playlist searches
      const playlistKeys = [];
      if (trackName) {
        const playlistKey = cacheKeys.playlistSearch(trackName, artistName);
        cache.delete(playlistKey);
        playlistKeys.push(playlistKey);
      }
      
      console.log(`Cache cleared for artist: ${artistName}`);
      res.json({ 
        message: `Cache cleared for artist: ${artistName}`,
        clearedKeys: [artistKey, ...playlistKeys],
        timestamp: new Date().toISOString()
      });
    } else if (type === 'playlists' && artistName) {
      // Clear all playlist-related cache for an artist
      let clearedCount = 0;
      
      // We can't easily iterate through cache keys, so we'll clear common combinations
      // This is a limitation of the current cache implementation
      cache.clear(); // For now, clear all cache when playlist refresh is requested
      clearedCount = 1;
      
      console.log(`Playlist cache cleared for artist: ${artistName}`);
      res.json({ 
        message: `Playlist cache cleared for artist: ${artistName}`,
        clearedCount,
        timestamp: new Date().toISOString()
      });
    } else {
      res.status(400).json({ 
        error: 'Invalid cache clear request. Use type=all, type=artist&artistName=name, or type=playlists&artistName=name' 
      });
    }
  } catch (error) {
    console.error('Error clearing cache:', error.message);
    res.status(500).json({ error: 'Failed to clear cache' });
  }
});

// Contact discovery endpoint
app.post('/api/discover-contacts', async (req, res) => {
  const ContactDiscoveryService = require('./services/contactDiscovery');
  const discoveryService = new ContactDiscoveryService();

  try {
    const { playlistOwners } = req.body;
    
    if (!playlistOwners || !Array.isArray(playlistOwners)) {
      return res.status(400).json({ error: 'playlistOwners array is required' });
    }

    // Use the contact discovery service
    const contactResults = await discoveryService.discoverContacts(playlistOwners);

    res.json({
      results: contactResults,
      disclaimer: 'This feature searches only publicly available information and respects privacy settings and terms of service of all platforms.',
      timestamp: new Date().toISOString(),
      totalProcessed: contactResults.length
    });

  } catch (error) {
    console.error('Error in contact discovery:', error.message);
    res.status(500).json({ error: 'Failed to discover contacts' });
  } finally {
    // Cleanup resources
    await discoveryService.cleanup();
  }
});

// Debug endpoint to test raw playlist search
app.get('/api/debug/search-raw', async (req, res) => {
  try {
    const { query } = req.query;
    
    if (!query) {
      return res.status(400).json({ error: 'query parameter is required' });
    }

    const token = await getSpotifyAccessToken();
    
    const response = await axios.get('https://api.spotify.com/v1/search', {
      headers: {
        'Authorization': `Bearer ${token}`
      },
      params: {
        q: query,
        type: 'playlist',
        limit: 50
      }
    });

    const playlists = response.data.playlists.items
      .filter(playlist => playlist && playlist.id) // Filter out null/undefined playlists
      .map(playlist => ({
        id: playlist.id,
        name: playlist.name || 'Untitled',
        description: playlist.description || '',
        owner: playlist.owner?.display_name || playlist.owner?.id || 'Unknown',
        public: playlist.public,
        tracks: playlist.tracks?.total || 0
      }));

    res.json({
      query,
      totalFound: response.data.playlists.total,
      playlistsReturned: playlists.length,
      playlists,
      targetPlaylistFound: playlists.some(p => p.id === '65kBe9zAyQBJPUHoRy38zv') // Updated to correct playlist ID
    });

  } catch (error) {
    console.error('Error in raw search:', error.response?.data || error.message);
    res.status(500).json({ error: 'Failed to perform raw search' });
  }
});

// Debug endpoint to test playlist verification
app.get('/api/debug/verify-playlist/:playlistId', async (req, res) => {
  try {
    const { playlistId } = req.params;
    const { artistName, artistId } = req.query;
    
    if (!artistName) {
      return res.status(400).json({ error: 'artistName parameter is required' });
    }

    const token = await getSpotifyAccessToken();
    
    // Get playlist details first
    const playlistResponse = await axios.get(`https://api.spotify.com/v1/playlists/${playlistId}`, {
      headers: {
        'Authorization': `Bearer ${token}`
      },
      params: {
        fields: 'id,name,description,public,owner'
      }
    });

    const playlist = playlistResponse.data;
    
    // Get first 50 tracks with detailed info
    const tracksResponse = await axios.get(`https://api.spotify.com/v1/playlists/${playlistId}/tracks`, {
      headers: {
        'Authorization': `Bearer ${token}`
      },
      params: {
        limit: 50,
        fields: 'items(track(id,name,artists(id,name))),total'
      }
    });

    const tracks = tracksResponse.data.items
      .filter(item => item.track)
      .map(item => ({
        id: item.track.id,
        name: item.track.name,
        artists: item.track.artists.map(artist => ({
          id: artist.id,
          name: artist.name
        }))
      }));

    // Check for matches
    const matchingTracks = tracks.filter(track => 
      track.artists.some(artist => {
        if (artistId && artist.id === artistId) {
          return true;
        }
        if (artist.name && artistName) {
          const artistNameLower = artist.name.toLowerCase().trim();
          const searchNameLower = artistName.toLowerCase().trim();
          return artistNameLower === searchNameLower || 
                 artistNameLower.includes(searchNameLower);
        }
        return false;
      })
    );

    res.json({
      playlist: {
        id: playlist.id,
        name: playlist.name,
        description: playlist.description,
        public: playlist.public,
        owner: playlist.owner
      },
      searchCriteria: {
        artistName,
        artistId
      },
      totalTracks: tracksResponse.data.total,
      tracksChecked: tracks.length,
      matchingTracks: matchingTracks.length,
      matches: matchingTracks,
      allArtistsFound: [...new Set(tracks.flatMap(track => track.artists.map(artist => artist.name)))].sort()
    });

  } catch (error) {
    console.error('Error in debug verification:', error.response?.data || error.message);
    res.status(500).json({ error: 'Failed to debug verify playlist' });
  }
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    timestamp: new Date().toISOString(),
    version: '1.0.0'
  });
});

// Legal and privacy endpoints
app.get('/api/privacy-policy', (req, res) => {
  res.json({
    title: 'Privacy Policy',
    lastUpdated: '2025-01-12',
    content: `
      This application respects user privacy and only accesses publicly available information.
      
      Data Collection:
      - We only collect data that is publicly available through official APIs
      - No personal data is stored permanently on our servers
      - Search results are cached temporarily for performance
      
      Third-Party Services:
      - Spotify Web API for music and playlist data
      - Social media platforms for publicly available profile information
      
      User Rights:
      - Users can request deletion of any cached data
      - All searches respect platform terms of service
      - Contact information is only gathered from public sources
      
      Contact: For privacy concerns, please contact the application administrator.
    `
  });
});

app.get('/api/terms-of-service', (req, res) => {
  res.json({
    title: 'Terms of Service',
    lastUpdated: '2025-01-12',
    content: `
      By using this application, you agree to the following terms:
      
      Acceptable Use:
      - This tool is for legitimate music promotion purposes only
      - Users must respect the privacy and preferences of playlist owners
      - No spam or unsolicited mass communications
      - Comply with all applicable laws and platform terms of service
      
      Limitations:
      - Contact information is gathered from publicly available sources only
      - We do not guarantee accuracy or completeness of contact data
      - Users are responsible for their own outreach communications
      
      Prohibited Activities:
      - Harassment or unwanted contact
      - Violation of platform terms of service
      - Automated mass messaging
      - Collection of private or protected information
      
      Disclaimer:
      - Use this tool responsibly and ethically
      - Respect others' privacy and communication preferences
      - The application developers are not responsible for user actions
    `
  });
});

// Error handling middleware
app.use((error, req, res, next) => {
  console.error('Unhandled error:', error);
  res.status(500).json({ error: 'Internal server error' });
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({ error: 'Endpoint not found' });
});

// Start server
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
  
  // Validate required environment variables
  if (!SPOTIFY_CLIENT_ID || !SPOTIFY_CLIENT_SECRET) {
    console.warn('WARNING: Spotify credentials not found in environment variables');
    console.warn('Please set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET');
  }
});

module.exports = app;
