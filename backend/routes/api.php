<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use App\Http\Controllers\HealthController;

Route::get('/health', [HealthController::class, 'index'])->name('health');

Route::middleware('auth:sanctum')->get('/user', function (Request $request) {
    return $request->user();
});