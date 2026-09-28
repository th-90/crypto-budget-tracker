<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\PortfolioController;
use App\Http\Controllers\Api\WalletController;
use Illuminate\Support\Facades\Route;

Route::prefix('auth')->group(function () {
    Route::post('/register', [AuthController::class, 'register']);
    Route::post('/login',    [AuthController::class, 'login']);

    Route::middleware('auth:api')->group(function () {
        Route::post('/logout', [AuthController::class, 'logout']);
        Route::get('/me',      [AuthController::class, 'me']);
    });
});

Route::middleware('auth:api')->group(function () {
    Route::get('/portfolio', [PortfolioController::class, 'index']);

    Route::get('/wallets',                [WalletController::class, 'index']);
    Route::post('/wallets',               [WalletController::class, 'store']);
    Route::delete('/wallets/{wallet}',    [WalletController::class, 'destroy']);
    Route::post('/wallets/{wallet}/sync', [WalletController::class, 'sync']);
});