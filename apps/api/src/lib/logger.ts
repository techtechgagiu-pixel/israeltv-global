import pino from 'pino';
import { config } from '../config';

export const loggerOptions: pino.LoggerOptions = {
  level: config.LOG_LEVEL,
  redact: {
    paths: ['req.headers.cookie', 'req.headers.authorization', 'req.headers["x-csrf-token"]', 'req.headers["x-itv-edge-key"]', 'password', '*.password', 'token', '*.token'],
    censor: '[redacted]',
  },
  ...(config.NODE_ENV === 'development' ? { transport: { target: 'pino-pretty', options: { singleLine: true } } } : {}),
};
export const logger = pino(loggerOptions);
