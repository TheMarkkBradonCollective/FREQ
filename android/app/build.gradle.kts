plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.freq.listener"
    compileSdk = 35

    // WebViewAssetLoader cannot serve compressed assets from the APK (ERR_NETWORK on load).
    androidResources {
        noCompress += listOf("html", "htm", "js", "mjs", "css", "json", "woff", "woff2", "ttf", "otf", "svg", "map")
    }

    defaultConfig {
        applicationId = "com.freq.listener"
        minSdk = 29
        targetSdk = 35
        versionCode = 7
        versionName = "0.1.6"
    }

    signingConfigs {
        create("beta") {
            storeFile = file("freq-listener-beta.jks")
            storePassword = "freqbeta2026"
            keyAlias = "freq-listener"
            keyPassword = "freqbeta2026"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("beta")
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        buildConfig = true
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.media:media:1.7.0")
    implementation("androidx.car.app:app:1.7.0")
}
