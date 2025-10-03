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

async function setupReviewsTable() {
    try {
        console.log('🚀 Setting up movie reviews table...');
        const client = await pool.connect();
        
        const tableCheck = await client.query(`
            SELECT EXISTS (
                SELECT FROM information_schema.tables 
                WHERE table_schema = 'public' 
                AND table_name = 'movie_reviews'
            );
        `);
        
        if (tableCheck.rows[0].exists) {
            console.log('✅ Movie reviews table already exists');
            const reviewCount = await client.query('SELECT COUNT(*) FROM movie_reviews');
            console.log(`📊 Current reviews in database: ${reviewCount.rows[0].count}`);
        } else {
            console.log('🔨 Creating movie_reviews table...');
            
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
            
            console.log('✅ Movie reviews table created successfully');
            
            await client.query(`
                CREATE TRIGGER update_movie_reviews_updated_at 
                BEFORE UPDATE ON movie_reviews 
                FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
            `);
            
            console.log('✅ Movie reviews trigger created successfully');
        }
        
        client.release();
        await pool.end();
        console.log('🎉 Movie reviews setup completed successfully!');
    } catch (error) {
        console.error('❌ Movie reviews setup failed:', error.message);
        console.error('Full error:', error);
        process.exit(1);
    }
}

setupReviewsTable();
