<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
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
        // The two documented budgets in project-docs/AGENTS.md:131-134, as
        // NAMED limiters rather than throttle:3,1 strings, for two reasons
        // that are both about the implicit key:
        //
        //  1. ThrottleRequests::resolveRequestSignature()
        //     (Illuminate/Routing/Middleware/ThrottleRequests.php:213-222)
        //     keys on the user id when the request is authenticated and on
        //     "domain|ip" only when it is not. login/register are
        //     unauthenticated today, so a plain string limit happens to be
        //     per-IP — a property of the current middleware stack, not a
        //     guarantee. Naming the key makes the limit survive a future
        //     auth:api wrapper on the same route.
        //  2. That signature does not include the route URI, so
        //     throttle:3,1 on two different routes silently shares ONE
        //     3-per-minute bucket between them. Here they are the same bucket
        //     on purpose (AGENTS.md:133 says "3/min on auth endpoints"), but it
        //     should be a decision, not a side effect.
        RateLimiter::for('auth-attempts', function (Request $request) {
            return Limit::perMinute(3)->by('ip:'.$request->ip());
        });

        // 60/min for authenticated traffic (AGENTS.md:132). Keyed on the user,
        // so it is a per-account budget rather than a per-address one — a
        // shared office IP does not spend a colleague's quota. The fallback to
        // IP is unreachable behind auth:api but keeps the key well defined
        // rather than null if this is ever reused on an open route.
        RateLimiter::for('api-authenticated', function (Request $request) {
            return Limit::perMinute(60)->by(
                'user:'.($request->user()?->getAuthIdentifier() ?? $request->ip())
            );
        });

        // 10/min for everything that reaches the API without a session
        // (AGENTS.md:132). There was no limiter here at all, so the floor on
        // unauthenticated traffic was "unlimited" — the documented budget was
        // written down and never wired. Keyed on IP because there is no user
        // to key on; the prefix keeps it from colliding with the per-user
        // bucket above if the same route ever takes auth.
        RateLimiter::for('api-unauthenticated', function (Request $request) {
            return Limit::perMinute(10)->by('ip:'.$request->ip());
        });

        // 12/min on the manual per-wallet sync (AGENTS.md has no line for this
        // one; it is deliberately tighter than the 60/min general budget). A
        // sync is user-triggered, so it is keyed on the account the same way:
        // a shared NAT address should not let one person exhaust everyone's
        // sync budget. Named rather than throttle:12,1 for the reason in the
        // comment above — a bare string shares its bucket across every route
        // using the same string, silently.
        RateLimiter::for('wallet-sync', function (Request $request) {
            return Limit::perMinute(12)->by(
                'user:'.($request->user()?->getAuthIdentifier() ?? $request->ip())
            );
        });

        // 300/min for the public scrape-protection tier (AGENTS.md:134).
        //
        // NOT WIRED TO ANY ROUTE, deliberately. PortfolioController has exactly
        // one action, index, and it sits inside the auth:api group, so there is
        // currently no public read to protect. The limit is defined here so the
        // budget exists and is reviewable, but attaching 300/min to an
        // authenticated route would REPLACE the 60/min above and quietly hand
        // every logged-in user a 5x larger budget. Wire it when a genuinely
        // public read-only route lands, and keep auth:api off it.
        RateLimiter::for('api-public', function (Request $request) {
            return Limit::perMinute(300)->by('ip:'.$request->ip());
        });
    }
}