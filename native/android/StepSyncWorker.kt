package app.sanctuary.dailytracker

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.time.TimeRangeFilter
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/**
 * Periodic WorkManager worker that synchronizes deduplicated daily steps
 * from Health Connect even while the app is backgrounded.
 */
class StepSyncWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        if (HealthConnectClient.getSdkStatus(applicationContext) != HealthConnectClient.SDK_AVAILABLE) {
            return Result.success()
        }

        val client = HealthConnectClient.getOrCreate(applicationContext)
        val granted = client.permissionController.getGrantedPermissions()
        if (!granted.contains(HealthPermission.getReadPermission(StepsRecord::class))) {
            return Result.success()
        }

        val today = LocalDate.now()
        val zone = ZoneId.systemDefault()
        val response = client.aggregate(
            AggregateRequest(
                metrics = setOf(StepsRecord.COUNT_TOTAL),
                timeRangeFilter = TimeRangeFilter.between(
                    today.atStartOfDay(zone).toInstant(),
                    today.plusDays(1).atStartOfDay(zone).toInstant()
                )
            )
        )
        val steps = response[StepsRecord.COUNT_TOTAL] ?: 0L

        applicationContext
            .getSharedPreferences("sanctuary_bg_steps", Context.MODE_PRIVATE)
            .edit()
            .putString("last_date", today.toString())
            .putLong("last_steps", steps)
            .putString("last_synced_at", Instant.now().toString())
            .apply()

        return Result.success()
    }
}
