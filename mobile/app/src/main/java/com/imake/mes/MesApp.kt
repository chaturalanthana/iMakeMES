package com.imake.mes

import android.app.Application
import com.imake.mes.data.ApiSettings
import com.imake.mes.data.MesApi

class MesApp : Application() {
    override fun onCreate() {
        super.onCreate()
        MesApi.setBaseUrl(ApiSettings.load(this))
    }
}
