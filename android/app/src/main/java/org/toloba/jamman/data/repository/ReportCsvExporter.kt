package org.toloba.jamman.data.repository

import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider
import java.io.File

object ReportCsvExporter {
    fun shareCsvReport(context: Context, fileName: String, headers: List<String>, rows: List<List<String>>) {
        val reportsDir = File(context.cacheDir, "reports").apply { mkdirs() }
        val file = File(reportsDir, fileName)
        val csv = buildString {
            appendLine(headers.joinToString(",") { escape(it) })
            rows.forEach { row -> appendLine(row.joinToString(",") { escape(it) }) }
        }
        file.writeText(csv)

        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        val shareIntent = Intent(Intent.ACTION_SEND).apply {
            type = "text/csv"
            putExtra(Intent.EXTRA_STREAM, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(Intent.createChooser(shareIntent, "Export $fileName"))
    }

    private fun escape(value: String): String {
        val clean = value.replace("\"", "\"\"")
        return if (clean.contains(',') || clean.contains('"') || clean.contains('\n')) "\"$clean\"" else clean
    }
}
