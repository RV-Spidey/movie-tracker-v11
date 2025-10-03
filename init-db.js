require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool(
    process.env.DATABASE_URL
        ? {
              connectionString: process.env.DATABASE_URL,
              ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false
          }
        : {
              host: process.env.DB_HOST || 'localhost',
              port: process.env.DB_PORT || 5432,
              user: process.env.DB_USER || 'postgres',
              password: process.env.DB_PASSWORD,
              database: process.env.DB_NAME || 'movie_tracker'
          }
);

async function initializeDatabase() {
    const client = await pool.connect();
    
    try {
        console.log('🚀 Initializing database...');
        
        // Create movies table if it doesn't exist
        const moviesTableCheck = await client.query(`
            SELECT EXISTS (
                SELECT FROM information_schema.tables 
                WHERE table_schema = 'public' AND table_name = 'movies'
            );
        `);
        
        if (!moviesTableCheck.rows[0].exists) {
            console.log('📦 Creating movies table...');
            await client.query(`
                CREATE TABLE movies (
                    id SERIAL PRIMARY KEY,
                    tmdb_id INTEGER NOT NULL,
                    title VARCHAR(255) NOT NULL,
                    director VARCHAR(255),
                    actors TEXT,
                    description TEXT,
                    genre VARCHAR(255),
                    list_name VARCHAR(20) NOT NULL CHECK (list_name IN ('watchlist', 'watched', 'favorites')),
                    no_of_times_watched INTEGER DEFAULT 0,
                    user_rating DECIMAL(3,1),
                    user_review TEXT,
                    poster_path VARCHAR(500),
                    release_date DATE,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                );
            `);
            
            await client.query(`
                CREATE OR REPLACE FUNCTION update_updated_at_column()
                RETURNS TRIGGER AS $$
                BEGIN
                    NEW.updated_at = CURRENT_TIMESTAMP;
                    RETURN NEW;
                END;
                $$ language 'plpgsql';
            `);
            
            await client.query(`
                CREATE TRIGGER update_movies_updated_at 
                BEFORE UPDATE ON movies 
                FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
            `);
            console.log('✅ Movies table created');
        }
        
        // Create users table if it doesn't exist
        const usersTableCheck = await client.query(`
            SELECT EXISTS (
                SELECT FROM information_schema.tables 
                WHERE table_schema = 'public' AND table_name = 'users'
            );
        `);
        
        if (!usersTableCheck.rows[0].exists) {
            console.log('📦 Creating users table...');
            await client.query(`
                CREATE TABLE users (
                    id SERIAL PRIMARY KEY,
                    first_name VARCHAR(100) NOT NULL,
                    last_name VARCHAR(100) NOT NULL,
                    email VARCHAR(255) UNIQUE NOT NULL,
                    password_hash VARCHAR(255) NOT NULL,
                    profile_image_url VARCHAR(500),
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                );
            `);
            console.log('✅ Users table created');
        }
        
        // Create sessions table if it doesn't exist
        const sessionsTableCheck = await client.query(`
            SELECT EXISTS (
                SELECT FROM information_schema.tables 
                WHERE table_schema = 'public' AND table_name = 'sessions'
            );
        `);
        
        if (!sessionsTableCheck.rows[0].exists) {
            console.log('📦 Creating sessions table...');
            await client.query(`
                CREATE TABLE sessions (
                    sid VARCHAR NOT NULL COLLATE "default",
                    sess JSON NOT NULL,
                    expire TIMESTAMP(6) NOT NULL
                )
                WITH (OIDS=FALSE);
            `);
            
            await client.query(`
                ALTER TABLE sessions ADD CONSTRAINT session_pkey PRIMARY KEY (sid) NOT DEFERRABLE INITIALLY IMMEDIATE;
            `);
            
            await client.query(`
                CREATE INDEX IDX_session_expire ON sessions (expire);
            `);
            console.log('✅ Sessions table created');
        }
        
        // Add user_id to movies if it doesn't exist
        const userIdCheck = await client.query(`
            SELECT column_name 
            FROM information_schema.columns 
            WHERE table_name='movies' AND column_name='user_id';
        `);
        
        if (userIdCheck.rows.length === 0) {
            console.log('📦 Adding user_id to movies table...');
            await client.query(`
                ALTER TABLE movies 
                ADD COLUMN user_id INTEGER REFERENCES users(id) ON DELETE CASCADE;
            `);
            console.log('✅ User_id column added');
        }
        
        // Create movie_reviews table if it doesn't exist
        const reviewsTableCheck = await client.query(`
            SELECT EXISTS (
                SELECT FROM information_schema.tables 
                WHERE table_schema = 'public' AND table_name = 'movie_reviews'
            );
        `);
        
        if (!reviewsTableCheck.rows[0].exists) {
            console.log('📦 Creating movie_reviews table...');
            await client.query(`
                CREATE TABLE movie_reviews (
                    id SERIAL PRIMARY KEY,
                    tmdb_id INTEGER NOT NULL,
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    rating DECIMAL(3,1) CHECK (rating >= 1 AND rating <= 10),
                    review_text TEXT,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE (tmdb_id, user_id)
                );
            `);
            
            await client.query(`
                CREATE TRIGGER update_movie_reviews_updated_at 
                BEFORE UPDATE ON movie_reviews 
                FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
            `);
            console.log('✅ Movie_reviews table created');
        }
        
        console.log('🎉 Database initialization complete!');
        
    } catch (error) {
        console.error('❌ Database initialization failed:', error);
        throw error;
    } finally {
        client.release();
    }
}

module.exports = initializeDatabase;

// Run if called directly
if (require.main === module) {
    initializeDatabase()
        .then(() => {
            pool.end();
            process.exit(0);
        })
        .catch((error) => {
            console.error(error);
            pool.end();
            process.exit(1);
        });
}
