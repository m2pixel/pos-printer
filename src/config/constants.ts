/**
 * Application Constants
 * Static configuration values that should not be changed by users
 */

export const APP_CONSTANTS = {
  /**
   * Backend API URL - Static for all users
   * This should not be exposed to or configurable by end users
   * 
   * Note: The actual URL is determined in ConfigService constructor
   * based on whether app is packaged (production) or not (development)
   */
  BACKEND_URL: process.env.BACKEND_URL || '', // Will be set in ConfigService
} as const;

