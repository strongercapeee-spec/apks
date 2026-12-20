/*
 * SPDX-FileCopyrightText: 2026 Aurora OSS
 * SPDX-FileCopyrightText: 2025 The Calyx Institute
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

package com.aurora.store.compose.ui.details.composable

import android.text.format.Formatter
import androidx.compose.animation.AnimatedContent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.tooling.preview.PreviewParameter
import androidx.compose.ui.tooling.preview.PreviewWrapper
import androidx.compose.ui.unit.dp
import com.aurora.gplayapi.model.App
import com.aurora.store.R
import com.aurora.store.compose.composable.sizedIcon
import com.aurora.store.compose.composable.VersionChangeText
import com.aurora.store.compose.composable.app.AnimatedAppIcon
import com.aurora.store.compose.preview.AppPreviewProvider
import com.aurora.store.compose.preview.ThemePreviewProvider
import com.aurora.store.data.model.AppState
import com.aurora.store.util.CommonUtil

/**
 * Composable to display basic app details: large icon on the left, title / developer / version
 * next to it and a compact stats line (rating, size, downloads) underneath.
 * @param app App to show details about
 * @param state State of the app
 * @param onNavigateToDetailsDevProfile Callback when the developer name is tapped
 */
@Composable
fun Details(
    app: App,
    state: AppState = AppState.Unavailable,
    onNavigateToDetailsDevProfile: (developerName: String) -> Unit = {}
) {
    val context = LocalContext.current
    val versionName = if (state is AppState.Installed) state.versionName else app.versionName
    val versionCode = if (state is AppState.Installed) state.versionCode else app.versionCode
    val rawSpeed = if (state is AppState.Downloading) state.speed else 0
    val rawTimeRemaining = if (state is AppState.Downloading) state.timeRemaining else 0

    // The raw values jump around from tick to tick; show a smoothed value so the time is calm.
    var speed by remember { mutableStateOf(0L) }
    var timeRemaining by remember { mutableStateOf(-1L) }
    LaunchedEffect(rawSpeed, rawTimeRemaining) {
        speed = if (speed <= 0L) rawSpeed else (speed * 0.85 + rawSpeed * 0.15).toLong()
        timeRemaining = when {
            rawTimeRemaining < 0 -> -1L
            timeRemaining < 0 -> rawTimeRemaining
            else -> (timeRemaining * 0.85 + rawTimeRemaining * 0.15).toLong()
        }
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Row(modifier = Modifier.fillMaxWidth()) {
            AnimatedAppIcon(
                modifier = Modifier.requiredSize(88.dp),
                iconUrl = app.iconArtwork.url.sizedIcon(256),
                inProgress = state.inProgress(),
                progress = state.progress()
            )
            Column(modifier = Modifier.padding(start = 16.dp)) {
                Text(
                    text = app.displayName,
                    style = MaterialTheme.typography.headlineSmall,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    modifier = Modifier
                        .clickable(
                            onClick = { onNavigateToDetailsDevProfile(app.developerName) }
                        ),
                    text = app.developerName,
                    style = MaterialTheme.typography.titleSmall,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    color = MaterialTheme.colorScheme.primary
                )
                AnimatedContent(targetState = state::class) { cState ->
                    if (cState == AppState.Updatable::class) {
                        VersionChangeText(
                            packageName = app.packageName,
                            versionName = versionName,
                            versionCode = versionCode
                        )
                        return@AnimatedContent
                    }

                    Text(
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        text = when (cState) {
                            AppState.Downloading::class -> {
                                "${Formatter.formatShortFileSize(context, speed)}/s" +
                                    ", " + CommonUtil.getETAString(context, timeRemaining)
                            }

                            AppState.Installing::class ->
                                stringResource(R.string.action_installing)

                            AppState.Queued::class -> stringResource(R.string.status_queued)

                            AppState.Purchasing::class ->
                                stringResource(R.string.preparing_to_download)

                            AppState.Verifying::class ->
                                stringResource(R.string.verifying_downloads)

                            else -> {
                                stringResource(R.string.version, versionName, versionCode)
                            }
                        }
                    )
                }
            }
        }

        // Value on top, small caption below, thin dividers in between (Play-style stats strip)
        val stats = listOfNotNull(
            app.labeledRating.takeIf { it.isNotBlank() && it != "0.0" }?.let { "$it ★" to "" },
            app.contentRating.title.takeIf { it.isNotBlank() }?.let { it to "" },
            if (app.size > 0) CommonUtil.addSiPrefix(app.size) to "" else null,
            app.downloadString.takeIf { it.isNotBlank() }
                ?.let { it to stringResource(R.string.app_info_downloads) }
        )
        if (stats.isNotEmpty()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(IntrinsicSize.Min),
                verticalAlignment = Alignment.CenterVertically
            ) {
                stats.forEachIndexed { index, (value, caption) ->
                    if (index > 0) {
                        Box(
                            modifier = Modifier
                                .width(1.dp)
                                .fillMaxHeight()
                                .background(MaterialTheme.colorScheme.outlineVariant)
                        )
                    }
                    Column(
                        modifier = Modifier.weight(1f),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Text(
                            text = value,
                            style = MaterialTheme.typography.titleMedium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        if (caption.isNotEmpty()) {
                            Text(
                                text = caption,
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
            }
        }
    }
}

@PreviewWrapper(ThemePreviewProvider::class)
@Preview(showBackground = true)
@Composable
private fun DetailsPreview(@PreviewParameter(AppPreviewProvider::class) app: App) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Details(app = app)
    }
}
