<?php

namespace App\Jobs;

use App\Models\Wallet;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Artisan;

/**
 * On-demand sync for a single wallet, off the request path.
 *
 * WalletController::sync dispatches this and returns 202. The point is that
 * the RPC fan-out never occupies a web worker: one base wallet walks every
 * active seeded token for the chain, each with up to 3 failover URLs at a 15s
 * timeout, which is minutes of work behind what used to be a button click.
 *
 * SerializesModels stores the wallet's UUID, not the model, and re-reads it
 * from the database when the job runs. That matters for more than memory: the
 * ownership check that authorised the dispatch is not carried along with the
 * job, so the worker re-derives the wallet from the primary key rather than
 * trusting anything the queued payload said about it.
 *
 * prices:refresh is intentionally not chained here — it refreshes every token
 * in the install, and the scheduler already runs it every five minutes.
 */
class SyncWalletJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    /**
     * Retries would re-walk the whole chain for a wallet that may have been
     * deleted or deactivated in between, and the command is idempotent, so a
     * single pass is the right call. Let it fail loudly and let the scheduler
     * pick the wallet up on its next tick.
     */
    public int $tries = 1;

    /**
     * Generous ceiling for the slowest chain, but bounded: without this a
     * wedged RPC leaves a worker occupied until the queue worker is killed
     * and restarted, which is a worse failure than a failed sync.
     */
    public int $timeout = 900;

    /**
     * User-triggered, so it runs on the `high` queue (AGENTS.md, "Background
     * jobs") rather than sharing `default` with the five-minute scheduled
     * price and wallet sweeps — a user clicking refresh should not queue behind
     * a full-install sweep, and a sweep should not sit behind a slow chain.
     *
     * Set in the constructor via onQueue() rather than as a `$queue` property:
     * Illuminate\Bus\Queueable already declares an untyped `$queue`, and
     * redeclaring it as `string` is a fatal trait/property mismatch.
     */
    public function __construct(public Wallet $wallet)
    {
        $this->onQueue('high');
    }

    public function handle(): void
    {
        // The id is passed explicitly rather than relying on the option default,
        // so a re-serialised job cannot widen its own scope.
        Artisan::call('wallets:sync', ['--wallet' => $this->wallet->id]);
    }
}
