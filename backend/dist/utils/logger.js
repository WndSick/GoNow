"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.logger = void 0;
exports.logger = {
    info: (event, payload = {}) => {
        // Structured JSON logging for MVP
        console.log(JSON.stringify({
            level: "INFO",
            timestamp: new Date().toISOString(),
            event,
            ...payload
        }));
    },
    warn: (event, payload = {}) => {
        console.warn(JSON.stringify({
            level: "WARN",
            timestamp: new Date().toISOString(),
            event,
            ...payload
        }));
    },
    error: (event, payload = {}) => {
        console.error(JSON.stringify({
            level: "ERROR",
            timestamp: new Date().toISOString(),
            event,
            ...payload
        }));
    }
};
