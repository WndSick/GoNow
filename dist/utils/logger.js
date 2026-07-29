"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.requestLogger = requestLogger;
const morgan_1 = __importDefault(require("morgan"));
function requestLogger() {
    return (0, morgan_1.default)("dev");
}
