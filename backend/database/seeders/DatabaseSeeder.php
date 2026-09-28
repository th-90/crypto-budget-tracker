<?php

namespace Database\Seeders;

use App\Models\User;
// use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    /**
     * Seed the application's database.
     *
     * IDEMPOTENT. `db:seed` must be re-runnable against a database that already
     * has data (staging refreshes, a dev DB that has never been wiped, a test
     * run). The stock Laravel `User::factory()->create()` is not: it blindly
     * inserts test@example.com and dies on users_email_unique the second time.
     * Verified failing before firstOrCreate was used here:
     *   UNIQUE constraint failed: users.email
     *   at database/seeders/DatabaseSeeder.php:18
     * Nothing is deleted to achieve that -- re-running is a no-op, not a wipe.
     */
    public function run(): void
    {
        // firstOrCreate, not factory()->create(): keyed on the unique email so
        // a second run matches the existing row instead of colliding with it.
        User::firstOrCreate(
            ['email' => 'test@example.com'],
            ['name' => 'Test User', 'password' => 'password'],
        );

        // Reference data the app cannot function without. ChainSeeder must run
        // before TokenSeeder: the seeded chain ids are the tokens' chain_id,
        // and TokenSeeder backfills chains.native_token_id.
        $this->call(ChainSeeder::class);
        $this->call(TokenSeeder::class);
    }
}
