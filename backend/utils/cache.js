// Simple in-memory cache implementation
// TODO: Replace with Redis for production use

class MemoryCache {
  constructor() {
    this.cache = new Map();
    this.timers = new Map();
  }

  set(key, value, ttlSeconds = 3600) {
    // Clear existing timer if key exists
    if (this.timers.has(key)) {
      clearTimeout(this.timers.get(key));
    }

    // Set the value
    this.cache.set(key, {
      value,
      timestamp: Date.now(),
      ttl: ttlSeconds * 1000
    });

    // Set expiration timer
    const timer = setTimeout(() => {
      this.delete(key);
    }, ttlSeconds * 1000);

    this.timers.set(key, timer);
  }

  get(key) {
    const item = this.cache.get(key);
    
    if (!item) {
      return null;
    }

    // Check if expired
    if (Date.now() - item.timestamp > item.ttl) {
      this.delete(key);
      return null;
    }

    return item.value;
  }

  delete(key) {
    // Clear timer
    if (this.timers.has(key)) {
      clearTimeout(this.timers.get(key));
      this.timers.delete(key);
    }

    // Remove from cache
    this.cache.delete(key);
  }

  clear() {
    // Clear all timers
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    
    this.timers.clear();
    this.cache.clear();
  }

  size() {
    return this.cache.size;
  }

  // Get cache statistics
  getStats() {
    const now = Date.now();
    let expired = 0;
    let active = 0;

    for (const [key, item] of this.cache.entries()) {
      if (now - item.timestamp > item.ttl) {
        expired++;
      } else {
        active++;
      }
    }

    return {
      total: this.cache.size,
      active,
      expired,
      memoryUsage: process.memoryUsage().heapUsed
    };
  }
}

// Create singleton instance
const cache = new MemoryCache();

// Cache key generators
const cacheKeys = {
  artist: (query) => `artist:${query.toLowerCase().trim()}`,
  topTracks: (artistId) => `tracks:${artistId}`,
  playlistSearch: (trackName, artistName) => `playlist_search:${trackName.toLowerCase()}:${artistName.toLowerCase()}`,
  playlistVerification: (playlistId, artistId) => `playlist_verify:${playlistId}:${artistId}`,
  spotifyToken: () => 'spotify:token'
};

module.exports = {
  cache,
  cacheKeys
};
