package org.toloba.jamman

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.lifecycle.viewmodel.compose.viewModel
import org.toloba.jamman.ui.navigation.TolobaNavHost
import org.toloba.jamman.ui.theme.TolobaTheme
import org.toloba.jamman.ui.viewmodel.TolobaViewModel

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            TolobaTheme {
                val viewModel: TolobaViewModel = viewModel()
                TolobaNavHost(viewModel = viewModel)
            }
        }
    }
}
