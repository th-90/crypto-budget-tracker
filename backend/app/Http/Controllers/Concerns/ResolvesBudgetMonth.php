<?php

namespace App\Http\Controllers\Concerns;

use App\Models\Category;
use Illuminate\Http\Request;

/**
 * Month-window resolution shared by the budget and transaction endpoints.
 *
 * The month is a half-open range [first day 00:00:00, first day of the next
 * month 00:00:00). Transactions are written at 00:00:00 UTC on their calendar
 * date precisely so that this range is exact and needs no timezone
 * conversion — see the Transaction model.
 *
 * ponytail: the window is UTC, not the user's configured timezone, because
 * the timezone setting does not exist yet (GET /settings/profile is unbuilt).
 * If it lands and a user's day boundary is not UTC, this becomes a per-user
 * offset on both boundaries.
 */
trait ResolvesBudgetMonth
{
    /**
     * @return array{month:string, year:int, number:int, start:string, end:string}
     */
    protected function budgetMonth(Request $request, ?string $month = null): array
    {
        $month ??= (string) $request->query('month', now()->format('Y-m'));

        if (! preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $month)) {
            abort(422, 'month must be formatted YYYY-MM.');
        }

        [$year, $number] = explode('-', $month);

        $start = sprintf('%04d-%02d-01 00:00:00', (int) $year, (int) $number);
        $end = (new \DateTimeImmutable($start))->modify('+1 month')->format('Y-m-d H:i:s');

        return [
            'month'  => $month,
            'year'   => (int) $year,
            'number' => (int) $number,
            'start'  => $start,
            'end'    => $end,
        ];
    }

    /**
     * The shape `Category` has in features/budget/types.ts:11-17.
     *
     * `id` is an auto-increment integer in the database but every TS interface
     * types it as `string`, and the contract requires a JSON string, so it is
     * cast here rather than changing the schema.
     */
    protected function categoryPayload(Category $category): array
    {
        return [
            'id'    => (string) $category->id,
            'name'  => $category->name,
            'type'  => $category->type,
            'color' => $category->color,
        ];
    }

    /**
     * `spent / limit * 100`, and exactly 0.0 when the limit is 0.
     *
     * The contract calls this out explicitly (contract:663): a zero limit must
     * not produce Infinity or null, both of which the UI would render as
     * garbage or crash on. Guarding the division is the whole point.
     */
    protected function pctUsed(float $spent, float $limit): float
    {
        return $limit > 0 ? round(($spent / $limit) * 100, 1) : 0.0;
    }
}
