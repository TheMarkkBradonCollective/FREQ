plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.tmbcworks.freq.listener"
    compileSdk = 35

    // WebViewAssetLoader cannot serve compressed assets from the APK (ERR_NETWORK on load).
    androidResources {
        noCompress += listOf("html", "htm", "js", "mjs", "css", "json", "woff", "woff2", "ttf", "otf", "svg", "map")
    }

    defaultConfig {
        applicationId = "com.tmbcworks.freq.listener"
        minSdk = 29
        targetSdk = 35
        versionCode = 17
        versionName = "1.3.2"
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
    implementation("androidx.media:media:1.7.0")
    testImplementation("junit:junit:4.13.2")
    implementation("androidx.car.app:app:1.7.0")
}
