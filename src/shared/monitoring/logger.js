// Logging utility for Lambda functions
// Provides structured logging with context and log levels

const LOG_LEVELS = {
    ERROR: 0,
    WARN: 1,
    INFO: 2,
    DEBUG: 3
};

const CURRENT_LOG_LEVEL = LOG_LEVELS[process.env.LOG_LEVEL || 'INFO'];

class Logger {
    constructor(context = {}) {
        this.context = {
            functionName: process.env.AWS_LAMBDA_FUNCTION_NAME,
            functionVersion: process.env.AWS_LAMBDA_FUNCTION_VERSION,
            requestId: context.requestId || context.awsRequestId,
            ...context
        };
    }

    formatLogEntry(level, message, data = {}, error = null) {
        const timestamp = new Date().toISOString();
        const logEntry = {
            timestamp,
            level,
            message,
            context: this.context,
            data,
            ...(error && {
                error: {
                    name: error.name,
                    message: error.message,
                    stack: error.stack
                }
            })
        };

        return JSON.stringify(logEntry);
    }

    shouldLog(level) {
        return LOG_LEVELS[level] <= CURRENT_LOG_LEVEL;
    }

    error(message, data = {}, error = null) {
        if (this.shouldLog('ERROR')) {
            console.error(this.formatLogEntry('ERROR', message, data, error));
        }
    }

    warn(message, data = {}) {
        if (this.shouldLog('WARN')) {
            console.warn(this.formatLogEntry('WARN', message, data));
        }
    }

    info(message, data = {}) {
        if (this.shouldLog('INFO')) {
            console.info(this.formatLogEntry('INFO', message, data));
        }
    }

    debug(message, data = {}) {
        if (this.shouldLog('DEBUG')) {
            console.debug(this.formatLogEntry('DEBUG', message, data));
        }
    }
}

function createLogger(lambdaContext = {}) {
    return new Logger({
        requestId: lambdaContext.awsRequestId,
        functionName: lambdaContext.functionName,
        functionVersion: lambdaContext.functionVersion
    });
}

module.exports = {
    Logger,
    createLogger,
    LOG_LEVELS
};
