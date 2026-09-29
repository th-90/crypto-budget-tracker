<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\ChainController;
use App\Http\Controllers\Api\PortfolioController;
use App\Http\Controllers\Api\WalletController;
use Illuminate\Support\Facades\Route;

Route::prefix('auth')
    // 10/min floor for the unauthenticated surface (AGENTS.md:132). register
    // and login additionally carry the stricter 3/min auth-attempts limiter, so
    // for those two this floor never trips first — it is here so that a route
    // added to this group later is never accidentally left unthrottled.
    ->middleware('throttle:api-unauthenticated')
    ->group(function () {
    // 3/min per IP on the credential endpoints (AGENTS.md:133). Both routes
    // share the 'auth-attempts' bucket: login was an unthrottled
    // credential-stuffing target, and register returns a distinguishable 422
    // for an existing email, which made it an account-existence oracle. One
    // shared bucket is the stricter reading of "3/min on auth endpoints" and it
    // is what makes enumerating addresses expensive as well as guessing
    // passwords.
    Route::post('/register', [AuthController::class, 'register'])
        ->middleware('throttle:auth-attempts');
    Route::post('/login',    [AuthController::class, 'login'])
        ->middleware('throttle:auth-attempts');

    // Same 60/min authenticated budget as the rest of the API — logout
    // revokes a token and /me is a free authenticated read, so a stolen token
    // is exactly the case this limit exists for.
    Route::middleware(['auth:api', 'throttle:api-authenticated'])->group(function () {
        Route::post('/logout', [AuthController::class, 'logout']);
        Route::get('/me',      [AuthController::class, 'me']);
    });
});

// 'auth:api' is listed before the limiter so $request->user() is populated
// when 'api-authenticated' resolves its key — 60/min per authenticated user
// (AGENTS.md:132).
Route::middleware(['auth:api', 'throttle:api-authenticated'])->group(function () {
    Route::get('/portfolio', [PortfolioController::class, 'index']);

    // Reference data for the add-wallet form. Read-only, no PII, but still
    // behind auth:api so the chain list is not a free oracle for scrapers.
    Route::get('/chains', [ChainController::class, 'index']);

    Route::get('/wallets',                [WalletController::class, 'index']);
    Route::post('/wallets',               [WalletController::class, 'store']);
    Route::delete('/wallets/{wallet}',    [WalletController::class, 'destroy']);

    // Throttled: dispatching a sync is cheap now that it is queued, but it is
    // still a way to make the install do outbound RPC work on demand. 12/min
    // is far above any human click rate and far below a spam loop. Named
    // limiter, not throttle:12,1 — see AppServiceProvider::boot().
    Route::post('/wallets/{wallet}/sync', [WalletController::class, 'sync'])
        ->middleware('throttle:wallet-sync');
});
