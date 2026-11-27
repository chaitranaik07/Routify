package app.sanctuary.dailytracker

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.net.Uri
import android.os.Build
import androidx.activity.result.ActivityResultLauncher
import androidx.core.content.ContextCompat
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.time.TimeRangeFilter
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.concurrent.TimeUnit

@CapacitorPlugin(
    name = "StepSync",
    permissions = [
        Permission(
            alias = "activityRecognition",
            strings = [Manifest.permission.ACTIVITY_RECOGNITION]
        )
    ]
)
class StepSyncPlugin : Plugin(), SensorEventListener {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var healthConnectLauncher: ActivityResultLauncher<Set<String>>? = null
    private var pendingPermissionCall: PluginCall? = null
    private var sensorManager: SensorManager? = null
    private var stepCounterSensor: Sensor? = null

    private val requiredHealthPermissions = setOf(
        HealthPermission.getReadPermission(StepsRecord::class)
    )

    override fun load() {
        super.load()
        healthConnectLauncher = activity.registerForActivityResult(
            PermissionController.createRequestPermissionResultContract()
        ) { granted ->
            val call = pendingPermissionCall
            pendingPermissionCall = null
            if (call != null) {
                val ok = granted.containsAll(requiredHealthPermissions)
                val out = JSObject()
                out.put("granted", ok)
                out.put("state", if (ok) "connected" else "permission_required")
                out.put("source", if (ok) "health_connect" else "none")
                out.put(
                    "message",
                    if (ok) "Connected to Android Health Connect."
                    else "Health Connect step permission was denied."
                )
                call.resolve(out)
            }
        }

        sensorManager = context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
        stepCounterSensor = sensorManager?.getDefaultSensor(Sensor.TYPE_STEP_COUNTER)
        if (hasActivityRecognitionPermission() && stepCounterSensor != null) {
            registerStepSensorListener()
        }
    }

    private fun hasActivityRecognitionPermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.ACTIVITY_RECOGNITION
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
    }

    private fun registerStepSensorListener() {
        val sensor = stepCounterSensor ?: return
        sensorManager?.registerListener(this, sensor, SensorManager.SENSOR_DELAY_NORMAL)
    }

    /**
     * Handles hardware TYPE_STEP_COUNTER accumulation safely across app restarts and reboots
     * without double-counting, storing per-day baselines in SharedPreferences.
     */
    override fun onSensorChanged(event: SensorEvent?) {
        if (event?.sensor?.type != Sensor.TYPE_STEP_COUNTER) return
        val totalSinceBoot = event.values.firstOrNull()?.toLong() ?: return
        val today = LocalDate.now().toString()
        val prefs = context.getSharedPreferences("sanctuary_sensor_steps", Context.MODE_PRIVATE)
        val savedDate = prefs.getString("date", null)
        val lastTotal = prefs.getLong("last_total_since_boot", -1L)
        var dailySteps = prefs.getLong("daily_steps", 0L)

        if (savedDate != today) {
            dailySteps = 0L
        } else if (lastTotal >= 0L && totalSinceBoot >= lastTotal) {
            dailySteps += (totalSinceBoot - lastTotal)
        }

        prefs.edit()
            .putString("date", today)
            .putLong("last_total_since_boot", totalSinceBoot)
            .putLong("daily_steps", dailySteps)
            .apply()
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    @PluginMethod
    fun getConnectionStatus(call: PluginCall) {
        scope.launch {
            val sdkStatus = HealthConnectClient.getSdkStatus(context)
            val sensorAvailable = stepCounterSensor != null

            if (sdkStatus == HealthConnectClient.SDK_AVAILABLE) {
                val client = HealthConnectClient.getOrCreate(context)
                val granted = client.permissionController.getGrantedPermissions()
                val hasHcPerms = granted.containsAll(requiredHealthPermissions)
                val out = JSObject()
                out.put("state", if (hasHcPerms) "connected" else "permission_required")
                out.put("source", if (hasHcPerms) "health_connect" else "none")
                out.put("healthConnectAvailable", true)
                out.put("sensorFallbackAvailable", sensorAvailable)
                out.put("permissionGranted", hasHcPerms)
                out.put(
                    "message",
                    if (hasHcPerms) "Connected to Android Health Connect."
                    else "Grant Health Connect step reading permission to sync daily steps."
                )
                call.resolve(out)
                return@launch
            }

            if (sensorAvailable && hasActivityRecognitionPermission()) {
                val out = JSObject()
                out.put("state", "connected")
                out.put("source", "android_sensor")
                out.put("healthConnectAvailable", false)
                out.put("sensorFallbackAvailable", true)
                out.put("permissionGranted", true)
                out.put("message", "Using Android hardware TYPE_STEP_COUNTER sensor.")
                call.resolve(out)
                return@launch
            }

            val state = when (sdkStatus) {
                HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED ->
                    "health_connect_update_required"
                else ->
                    if (sensorAvailable) "permission_required" else "health_connect_missing"
            }

            val out = JSObject()
            out.put("state", state)
            out.put("source", "none")
            out.put("healthConnectAvailable", false)
            out.put("sensorFallbackAvailable", sensorAvailable)
            out.put("permissionGranted", false)
            out.put(
                "message",
                if (state == "health_connect_missing")
                    "Health Connect is not installed on this device."
                else
                    "Step permission is required to read daily phone steps."
            )
            call.resolve(out)
        }
    }

    @PluginMethod
    fun requestPermissions(call: PluginCall) {
        val sdkStatus = HealthConnectClient.getSdkStatus(context)
        if (sdkStatus == HealthConnectClient.SDK_AVAILABLE) {
            pendingPermissionCall = call
            healthConnectLauncher?.launch(requiredHealthPermissions)
            return
        }

        if (stepCounterSensor != null) {
            if (hasActivityRecognitionPermission()) {
                registerStepSensorListener()
                val out = JSObject()
                out.put("granted", true)
                out.put("state", "connected")
                out.put("source", "android_sensor")
                out.put("message", "Android step sensor enabled.")
                call.resolve(out)
            } else {
                requestPermissionForAlias("activityRecognition", call, "activityRecognitionCallback")
            }
            return
        }

        val out = JSObject()
        out.put("granted", false)
        out.put("state", "health_connect_missing")
        out.put("source", "none")
        out.put("message", "Install Health Connect from Google Play to enable automatic step tracking.")
        call.resolve(out)
    }

    @PermissionCallback
    private fun activityRecognitionCallback(call: PluginCall) {
        val granted = getPermissionState("activityRecognition") == PermissionState.GRANTED
        if (granted) registerStepSensorListener()
        val out = JSObject()
        out.put("granted", granted)
        out.put("state", if (granted) "connected" else "permission_required")
        out.put("source", if (granted) "android_sensor" else "none")
        out.put(
            "message",
            if (granted) "Android TYPE_STEP_COUNTER enabled."
            else "Physical activity permission was denied."
        )
        call.resolve(out)
    }

    /**
     * Reads deduplicated daily step counts using Health Connect AggregateRequest
     * (StepsRecord.COUNT_TOTAL automatically avoids double-counting across watch/phone).
     * Falls back to TYPE_STEP_COUNTER only if Health Connect is unavailable.
     */
    @PluginMethod
    fun readDailySteps(call: PluginCall) {
        val datesArr = call.getArray("dates") ?: JSArray()
        val dates = (0 until datesArr.length()).mapNotNull { datesArr.optString(it) }

        scope.launch {
            val nowIso = Instant.now().toString()
            val resultDays = JSArray()
            val sdkStatus = HealthConnectClient.getSdkStatus(context)

            if (sdkStatus == HealthConnectClient.SDK_AVAILABLE) {
                val client = HealthConnectClient.getOrCreate(context)
                val zone = ZoneId.systemDefault()
                for (dateStr in dates) {
                    val localDate = LocalDate.parse(dateStr)
                    val start = localDate.atStartOfDay(zone).toInstant()
                    val end = localDate.plusDays(1).atStartOfDay(zone).toInstant()
                    val response = client.aggregate(
                        AggregateRequest(
                            metrics = setOf(StepsRecord.COUNT_TOTAL),
                            timeRangeFilter = TimeRangeFilter.between(start, end)
                        )
                    )
                    val steps = response[StepsRecord.COUNT_TOTAL] ?: 0L
                    val dayObj = JSObject()
                    dayObj.put("date", dateStr)
                    dayObj.put("steps", steps)
                    dayObj.put("source", "health_connect")
                    dayObj.put("syncedAt", nowIso)
                    resultDays.put(dayObj)
                }

                val out = JSObject()
                out.put("days", resultDays)
                out.put("source", "health_connect")
                out.put("syncedAt", nowIso)
                call.resolve(out)
                return@launch
            }

            // Fallback: hardware TYPE_STEP_COUNTER for today
            val prefs = context.getSharedPreferences("sanctuary_sensor_steps", Context.MODE_PRIVATE)
            val savedDate = prefs.getString("date", null)
            val todaySteps = if (savedDate == LocalDate.now().toString()) {
                prefs.getLong("daily_steps", 0L)
            } else {
                0L
            }
            for (dateStr in dates) {
                if (dateStr == LocalDate.now().toString()) {
                    val dayObj = JSObject()
                    dayObj.put("date", dateStr)
                    dayObj.put("steps", todaySteps)
                    dayObj.put("source", "android_sensor")
                    dayObj.put("syncedAt", nowIso)
                    resultDays.put(dayObj)
                }
            }

            val out = JSObject()
            out.put("days", resultDays)
            out.put("source", "android_sensor")
            out.put("syncedAt", nowIso)
            call.resolve(out)
        }
    }

    @PluginMethod
    fun openHealthConnectInstall(call: PluginCall) {
        val intent = Intent(Intent.ACTION_VIEW).apply {
            data = Uri.parse("market://details?id=com.google.android.apps.healthdata")
            setPackage("com.android.vending")
        }
        activity.startActivity(intent)
        call.resolve()
    }

    @PluginMethod
    fun openHealthConnectSettings(call: PluginCall) {
        val intent = Intent("androidx.health.ACTION_HEALTH_CONNECT_SETTINGS")
        activity.startActivity(intent)
        call.resolve()
    }

    @PluginMethod
    fun enableBackgroundSync(call: PluginCall) {
        val interval = call.getInt("intervalMinutes") ?: 15
        val request = PeriodicWorkRequestBuilder<StepSyncWorker>(
            interval.toLong().coerceAtLeast(15L),
            TimeUnit.MINUTES
        ).build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
            "sanctuary_step_sync",
            ExistingPeriodicWorkPolicy.KEEP,
            request
        )
        val out = JSObject()
        out.put("enabled", true)
        call.resolve(out)
    }
}
