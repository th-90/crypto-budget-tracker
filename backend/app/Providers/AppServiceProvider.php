<?php

namespace App\Providers;

use Illuminate\Support\ServiceProvider;
use Laravel\Passport\Passport;
use Laravel\Passport\Bridge\PersonalAccessGrant;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        // Passport TTLs MUST be set in register() (not boot) because they are
        // captured when grants are registered in PassportServiceProvider::register()
        // Personal access tokens (used for API auth) go through PersonalAccessGrant
        $this->app->afterResolving(PersonalAccessGrant::class, function ($grant) {
            $grant->setPersonalAccessTokensExpireIn(now()->addHours(24));
        });

        // Access tokens for other grants (auth code, client credentials, etc.)
        $this->app->afterResolving(\Laravel\Passport\Bridge\AccessToken::class, function () {
            Passport::tokensExpireIn(now()->addHours(24));
            Passport::refreshTokensExpireIn(now()->addHours(24));
        });
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        //
    }
}