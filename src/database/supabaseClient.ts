import { PrismaClient } from '../generated/supabase/index.js';
import dotenv from 'dotenv';

dotenv.config();

const SUPABASE_DATABASE_LINK = process.env.SUPABASE_DATABASE_LINK as string;

let supabaseClient: PrismaClient | null = null;
let isConnected = false;
let reconnectAttempts = 0;
let isReconnecting = false;
const MAX_RECONNECT_ATTEMPTS = 10;
const BASE_RETRY_DELAY = 1000; // 1 second

let resolveDbReady: () => void;
const supabaseDbReady = new Promise<void>((resolve) => {
    resolveDbReady = resolve;
});

// Helper function to calculate exponential backoff delay
function getRetryDelay(attempt: number): number {
    return Math.min(BASE_RETRY_DELAY * Math.pow(2, attempt), 30000); // Max 30 seconds
}

function setupConnectionHandlers() {
    if (!supabaseClient) return;

    // Handle graceful shutdown
    process.on('SIGINT', async () => {
        if (supabaseClient) {
            await supabaseClient.$disconnect();
            console.log('🔌 Supabase Prisma client disconnected');
        }
        process.exit(0);
    });

    process.on('SIGTERM', async () => {
        if (supabaseClient) {
            await supabaseClient.$disconnect();
            console.log('🔌 Supabase Prisma client disconnected');
        }
        process.exit(0);
    });
}

function handleDisconnection() {
    if (isReconnecting) {
        console.log('🔄 Supabase reconnection already in progress, skipping...');
        return;
    }

    supabaseClient = null;
    isConnected = false;
    scheduleReconnect();
}

function scheduleReconnect() {
    if (isReconnecting) return;

    if (reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
        console.error(`❌ Supabase max reconnection attempts (${MAX_RECONNECT_ATTEMPTS}) reached. Giving up.`);
        isReconnecting = false;
        return;
    }

    isReconnecting = true;
    const delay = getRetryDelay(reconnectAttempts);
    reconnectAttempts++;

    console.log(`🔄 Scheduling Supabase reconnection attempt ${reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS} in ${delay}ms`);

    setTimeout(async () => {
        try {
            await initSupabaseClient();
        } catch (error) {
            console.error('Supabase reconnection attempt failed:', error);
        } finally {
            isReconnecting = false;
        }
    }, delay);
}

async function initSupabaseClient() {
    try {
        if (!SUPABASE_DATABASE_LINK) {
            console.warn("⚠️  SUPABASE_DATABASE_LINK not configured. Supabase features will be disabled.");
            return;
        }

        console.log("🔗 Attempting to connect to Supabase database...");
        supabaseClient = new PrismaClient({
            datasources: {
                db: {
                    url: SUPABASE_DATABASE_LINK
                }
            },
            log: ['error', 'warn'],
        });

        // Test the connection
        await supabaseClient.$connect();

        // Setup connection event handlers
        setupConnectionHandlers();

        isConnected = true;
        reconnectAttempts = 0; // Reset on successful connection
        console.log("✅ Supabase database connected successfully via Prisma");
        resolveDbReady();
    } catch (e) {
        console.warn("⚠️  Unable to connect to Supabase database. Supabase features will be disabled.");
        console.warn("Supabase database error:", e instanceof Error ? e.message : e);
        supabaseClient = null;
        isConnected = false;

        // Schedule reconnection attempt only if not already reconnecting
        if (!isReconnecting) {
            scheduleReconnect();
        }
    }
}

// Function to manually trigger reconnection (useful for testing)
export function reconnectSupabaseDatabase() {
    if (supabaseClient) {
        supabaseClient.$disconnect();
    }
    reconnectAttempts = 0;
    isReconnecting = false;
    initSupabaseClient();
}

// Function to get the client instance
export function getSupabaseClient(): PrismaClient | null {
    return supabaseClient;
}

// Initialize database connection (non-blocking)
initSupabaseClient().catch(() => {
    // Error already handled in initSupabaseClient
});

export { supabaseClient, isConnected as supabaseConnected, supabaseDbReady, initSupabaseClient };
export default supabaseClient;

