// Rate limiter and concurrent request manager for Spotify API

class RateLimiter {
  constructor(maxConcurrent = 5, requestsPerMinute = 100) {
    this.maxConcurrent = maxConcurrent;
    this.requestsPerMinute = requestsPerMinute;
    this.activeRequests = 0;
    this.requestQueue = [];
    this.requestTimes = [];
    this.isProcessing = false;
  }

  // Add a request to the queue
  async executeRequest(requestFunction) {
    return new Promise((resolve, reject) => {
      this.requestQueue.push({
        execute: requestFunction,
        resolve,
        reject,
        timestamp: Date.now()
      });

      this.processQueue();
    });
  }

  // Process the request queue
  async processQueue() {
    if (this.isProcessing || this.requestQueue.length === 0) {
      return;
    }

    this.isProcessing = true;

    while (this.requestQueue.length > 0 && this.canMakeRequest()) {
      const request = this.requestQueue.shift();
      this.executeQueuedRequest(request);
    }

    this.isProcessing = false;

    // Schedule next processing if there are still requests in queue
    if (this.requestQueue.length > 0) {
      const delay = this.getDelayUntilNextRequest();
      setTimeout(() => this.processQueue(), delay);
    }
  }

  // Check if we can make a request based on rate limits
  canMakeRequest() {
    // Check concurrent limit
    if (this.activeRequests >= this.maxConcurrent) {
      return false;
    }

    // Check rate limit (requests per minute)
    const now = Date.now();
    const oneMinuteAgo = now - 60000;
    
    // Remove old request times
    this.requestTimes = this.requestTimes.filter(time => time > oneMinuteAgo);
    
    return this.requestTimes.length < this.requestsPerMinute;
  }

  // Get delay until next request can be made
  getDelayUntilNextRequest() {
    if (this.activeRequests >= this.maxConcurrent) {
      return 100; // Check again in 100ms
    }

    const now = Date.now();
    const oneMinuteAgo = now - 60000;
    
    // Find the oldest request within the last minute
    const oldestRequest = this.requestTimes.find(time => time > oneMinuteAgo);
    
    if (!oldestRequest || this.requestTimes.length < this.requestsPerMinute) {
      return 0; // Can make request immediately
    }

    // Calculate delay until oldest request is more than a minute old
    return Math.max(0, oldestRequest + 60000 - now);
  }

  // Execute a queued request
  async executeQueuedRequest(request) {
    this.activeRequests++;
    this.requestTimes.push(Date.now());

    try {
      const result = await request.execute();
      request.resolve(result);
    } catch (error) {
      request.reject(error);
    } finally {
      this.activeRequests--;
      
      // Continue processing queue after a small delay
      setTimeout(() => this.processQueue(), 50);
    }
  }

  // Execute multiple requests concurrently with rate limiting
  async executeParallel(requestFunctions, maxConcurrent = null) {
    const actualMaxConcurrent = maxConcurrent || this.maxConcurrent;
    const results = [];
    const errors = [];

    // Process requests in batches
    for (let i = 0; i < requestFunctions.length; i += actualMaxConcurrent) {
      const batch = requestFunctions.slice(i, i + actualMaxConcurrent);
      
      const batchPromises = batch.map(async (requestFn, index) => {
        try {
          const result = await this.executeRequest(requestFn);
          return { index: i + index, result, error: null };
        } catch (error) {
          return { index: i + index, result: null, error };
        }
      });

      const batchResults = await Promise.all(batchPromises);
      
      // Organize results
      batchResults.forEach(({ index, result, error }) => {
        if (error) {
          errors.push({ index, error });
        } else {
          results[index] = result;
        }
      });
    }

    return { results, errors };
  }

  // Get current status
  getStatus() {
    const now = Date.now();
    const oneMinuteAgo = now - 60000;
    const recentRequests = this.requestTimes.filter(time => time > oneMinuteAgo).length;

    return {
      activeRequests: this.activeRequests,
      queuedRequests: this.requestQueue.length,
      recentRequests,
      canMakeRequest: this.canMakeRequest(),
      nextRequestDelay: this.getDelayUntilNextRequest()
    };
  }
}

// Create singleton instance for Spotify API
const spotifyRateLimiter = new RateLimiter(5, 100); // 5 concurrent, 100 per minute

module.exports = {
  RateLimiter,
  spotifyRateLimiter
};
