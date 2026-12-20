/*
 * SPDX-FileCopyrightText: 2026 Aurora OSS
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

package com.aurora.store.compose.composable

/**
 * Asks the Play image server for an icon of roughly [px] pixels instead of the full-size original.
 * Smaller files load much faster in lists. Other hosts are left untouched.
 */
fun String.sizedIcon(px: Int): String {
    if (!(contains("googleusercontent.com") || contains("ggpht.com"))) return this
    return substringBefore("=") + "=s$px-rw"
}
