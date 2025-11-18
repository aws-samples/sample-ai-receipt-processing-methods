const jwt = require('jsonwebtoken');
const axios = require('axios');
const jwkToPem = require('jwk-to-pem');

const COGNITO_REGION = process.env.AWS_REGION || process.env.REGION;
if (!COGNITO_REGION) {
  throw new Error('AWS_REGION or REGION environment variable must be set');
}
const USER_POOL_ID = process.env.COGNITO_USER_POOL_ID;
const COGNITO_ISSUER = `https://cognito-idp.${COGNITO_REGION}.amazonaws.com/${USER_POOL_ID}`;

let cachedKeys;

async function getPublicKeys() {
    if (!cachedKeys) {
        try {
            const response = await axios.get(`${COGNITO_ISSUER}/.well-known/jwks.json`);
            cachedKeys = response.data.keys.reduce((agg, key) => {
                agg[key.kid] = key;
                return agg;
            }, {});
            console.log('🔐 Cached Cognito public keys');
        } catch (error) {
            console.error('🔐 Failed to fetch Cognito public keys:', error);
            throw new Error('Failed to fetch public keys');
        }
    }
    return cachedKeys;
}

async function verifyToken(token) {
    try {
        if (!token) {
            throw new Error('No token provided');
        }

        if (!USER_POOL_ID) {
            throw new Error('COGNITO_USER_POOL_ID environment variable not set');
        }

        const keys = await getPublicKeys();
        const decodedHeader = jwt.decode(token, { complete: true });

        if (!decodedHeader || !keys[decodedHeader.header.kid]) {
            throw new Error('Invalid token - no matching key');
        }

        const key = keys[decodedHeader.header.kid];
        const publicKey = jwkToPem(key);

        const decoded = jwt.verify(token, publicKey, {
            issuer: COGNITO_ISSUER,
            algorithms: ['RS256'],
        });

        // Token verified successfully
        return decoded;
    } catch (error) {
        console.error('🔐 Token verification failed:', error.message);
        throw new Error('Unauthorized');
    }
}

// Extract token from Authorization header
function extractTokenFromHeader(authHeader) {
    if (!authHeader) {
        return null;
    }
    
    const parts = authHeader.split(' ');
    if (parts.length !== 2 || parts[0] !== 'Bearer') {
        return null;
    }
    
    return parts[1];
}

// Middleware function for Lambda handlers
async function requireAuth(event) {
    const authHeader = event.headers?.Authorization || event.headers?.authorization;
    const token = extractTokenFromHeader(authHeader);
    
    if (!token) {
        throw new Error('Missing or invalid Authorization header');
    }
    
    const decoded = await verifyToken(token);
    
    // Add user info to event for use in handler
    event.user = {
        userId: decoded.sub,
        email: decoded.email,
        username: decoded['cognito:username'] || decoded.email,
    };
    
    return decoded;
}

module.exports = {
    verifyToken,
    extractTokenFromHeader,
    requireAuth,
};