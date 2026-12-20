package com.nightmelody.pro

import android.Manifest
import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.lifecycle.lifecycleScope
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.ListenableFuture
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.concurrent.ExecutionException

private val Night = Color(0xFF09090D)
private val Panel = Color(0xFF1A1A22)
private val Accent = Color(0xFF9B78E8)

class MainActivity : ComponentActivity() {
    private val tracks = mutableStateListOf<Track>()
    private var controller by mutableStateOf<MediaController?>(null)
    private var currentTitle by mutableStateOf("هنوز آهنگی پخش نشده")
    private var currentArtist by mutableStateOf("کتابخانه Night Melody")
    private var isPlaying by mutableStateOf(false)
    private var permissionGranted by mutableStateOf(false)
    private var scanMessage by mutableStateOf("برای ساخت کتابخانه، دسترسی موسیقی را فعال کن.")
    private var controllerFuture: ListenableFuture<MediaController>? = null

    private val permissionLauncher = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        permissionGranted = granted
        if (granted) scanLibrary() else scanMessage = "بدون مجوز، اسکن خودکار موسیقی ممکن نیست."
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        connectController()
        setContent {
            MaterialTheme(colorScheme = darkColorScheme(
                background = Night, surface = Panel, primary = Accent,
                onBackground = Color.White, onSurface = Color.White
            )) {
                NightMelodyScreen(
                    tracks = tracks,
                    title = currentTitle,
                    artist = currentArtist,
                    playing = isPlaying,
                    message = scanMessage,
                    onScan = { requestMusicPermission() },
                    onPlay = { index -> playTrack(index) },
                    onToggle = { controller?.let { if (it.isPlaying) it.pause() else it.play(); isPlaying = it.isPlaying } },
                    onNext = { controller?.seekToNextMediaItem() },
                    onPrevious = { controller?.seekToPreviousMediaItem() }
                )
            }
        }
        requestMusicPermission()
    }

    private fun musicPermission(): String =
        if (Build.VERSION.SDK_INT >= 33) Manifest.permission.READ_MEDIA_AUDIO
        else Manifest.permission.READ_EXTERNAL_STORAGE

    private fun requestMusicPermission() {
        val p = musicPermission()
        if (ContextCompat.checkSelfPermission(this, p) == PackageManager.PERMISSION_GRANTED) {
            permissionGranted = true
            scanLibrary()
        } else permissionLauncher.launch(p)
    }

    private fun scanLibrary() {
        if (!permissionGranted && ContextCompat.checkSelfPermission(this, musicPermission()) != PackageManager.PERMISSION_GRANTED) return
        scanMessage = "در حال اسکن آهنگ‌های قابل‌دسترسی دستگاه…"
        lifecycleScope.launch {
            val result = withContext(Dispatchers.IO) { queryAudio(this@MainActivity) }
            tracks.clear()
            tracks.addAll(result)
            scanMessage = if (result.isEmpty()) "آهنگی پیدا نشد. فایل‌های صوتی دستگاه را بررسی کن."
                else "${result.size} آهنگ به کتابخانه اضافه شد."
            if (result.isNotEmpty()) prepareQueue(result)
        }
    }

    private fun queryAudio(context: Context): List<Track> {
        val collection = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
        val projection = arrayOf(
            MediaStore.Audio.Media._ID,
            MediaStore.Audio.Media.TITLE,
            MediaStore.Audio.Media.ARTIST,
            MediaStore.Audio.Media.ALBUM,
            MediaStore.Audio.Media.DURATION
        )
        val list = mutableListOf<Track>()
        context.contentResolver.query(
            collection, projection, "${MediaStore.Audio.Media.IS_MUSIC} != 0",
            null, "${MediaStore.Audio.Media.TITLE} COLLATE NOCASE ASC"
        )?.use { cursor ->
            val idCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media._ID)
            val titleCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.TITLE)
            val artistCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ARTIST)
            val albumCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ALBUM)
            val durationCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DURATION)
            while (cursor.moveToNext()) {
                val id = cursor.getLong(idCol)
                val uri = android.content.ContentUris.withAppendedId(collection, id)
                list += Track(id, cursor.getString(titleCol) ?: "بدون عنوان",
                    cursor.getString(artistCol)?.takeUnless { it == "<unknown>" } ?: "هنرمند نامشخص",
                    cursor.getString(albumCol) ?: "آلبوم نامشخص", uri, cursor.getLong(durationCol))
            }
        }
        return list
    }

    private fun connectController() {
        val token = SessionToken(this, ComponentName(this, PlaybackService::class.java))
        controllerFuture = MediaController.Builder(this, token).buildAsync()
        controllerFuture?.addListener({
            try { controller = controllerFuture?.get() } catch (_: Exception) { }
        }, ContextCompat.getMainExecutor(this))
    }

    private fun prepareQueue(items: List<Track>) {
        val c = controller ?: return
        val mediaItems = items.map { t ->
            MediaItem.Builder().setMediaId(t.id.toString()).setUri(t.uri)
                .setMediaMetadata(MediaMetadata.Builder().setTitle(t.title).setArtist(t.artist).setAlbumTitle(t.album).build())
                .build()
        }
        c.setMediaItems(mediaItems)
        c.prepare()
    }

    private fun playTrack(index: Int) {
        val c = controller ?: return
        if (c.mediaItemCount == 0) prepareQueue(tracks)
        c.seekTo(index, 0)
        c.play()
        currentTitle = tracks.getOrNull(index)?.title ?: "Night Melody"
        currentArtist = tracks.getOrNull(index)?.artist ?: ""
        isPlaying = true
    }

    override fun onStart() {
        super.onStart()
        controller?.addListener(object : androidx.media3.common.Player.Listener {
            override fun onIsPlayingChanged(playing: Boolean) { isPlaying = playing }
            override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
                currentTitle = mediaItem?.mediaMetadata?.title?.toString() ?: "Night Melody"
                currentArtist = mediaItem?.mediaMetadata?.artist?.toString() ?: ""
            }
        })
    }

    override fun onDestroy() {
        controllerFuture?.let { MediaController.releaseFuture(it) }
        super.onDestroy()
    }
}

@Composable
private fun NightMelodyScreen(
    tracks: List<Track>, title: String, artist: String, playing: Boolean, message: String,
    onScan: () -> Unit, onPlay: (Int) -> Unit, onToggle: () -> Unit,
    onNext: () -> Unit, onPrevious: () -> Unit
) {
    var query by remember { mutableStateOf("") }
    var selectedTab by remember { mutableStateOf("آهنگ‌ها") }
    val shown = tracks.withIndex().filter {
        val t = it.value
        (t.title + t.artist + t.album).contains(query, ignoreCase = true)
    }
    Scaffold(
        containerColor = Night,
        bottomBar = {
            Surface(color = Panel, tonalElevation = 8.dp) {
                Row(Modifier.fillMaxWidth().padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(title, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(artist, color = Color.LightGray, fontSize = 12.sp)
                    }
                    IconButton(onClick = onPrevious) { Icon(Icons.Default.SkipPrevious, "قبلی") }
                    IconButton(onClick = onToggle) { Icon(if (playing) Icons.Default.Pause else Icons.Default.PlayArrow, "پخش") }
                    IconButton(onClick = onNext) { Icon(Icons.Default.SkipNext, "بعدی") }
                }
            }
        }
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).background(Night)) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 18.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("NIGHT MELODY", color = Color.White, fontWeight = FontWeight.Black, fontSize = 20.sp)
                    Text("PRO • NATIVE AUDIO", color = Accent, fontSize = 10.sp, letterSpacing = 3.sp)
                }
                IconButton(onClick = onScan) { Icon(Icons.Default.Refresh, "اسکن دوباره", tint = Color.White) }
            }
            OutlinedTextField(
                value = query, onValueChange = { query = it }, modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                placeholder = { Text("جستجوی آهنگ، هنرمند یا آلبوم…") },
                leadingIcon = { Icon(Icons.Default.Search, null) }, singleLine = true,
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = Accent, unfocusedBorderColor = Color.DarkGray,
                    focusedTextColor = Color.White, unfocusedTextColor = Color.White
                )
            )
            Text(message, color = Color.LightGray, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 20.dp, vertical = 12.dp))
            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("آهنگ‌ها", "هنرمندان", "آلبوم‌ها").forEach { tab ->
                    FilterChip(selected = selectedTab == tab, onClick = { selectedTab = tab }, label = { Text(tab) })
                }
            }
            LazyColumn(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                itemsIndexed(shown) { _, entry ->
                    val index = entry.index
                    val track = entry.value
                    Row(
                        Modifier.fillMaxWidth().clickable { onPlay(index) }.padding(vertical = 10.dp, horizontal = 6.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Surface(color = Panel, shape = RoundedCornerShape(12.dp), modifier = Modifier.size(48.dp)) {
                            Box(contentAlignment = Alignment.Center) { Icon(Icons.Default.Album, null, tint = Accent) }
                        }
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text(track.title, color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text("${track.artist} • ${track.album}", color = Color.Gray, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        Icon(Icons.Default.PlayCircle, null, tint = Accent)
                    }
                    HorizontalDivider(color = Color(0xFF292932))
                }
            }
            if (tracks.isEmpty()) {
                Button(onClick = onScan, modifier = Modifier.fillMaxWidth().padding(18.dp)) { Text("اسکن کتابخانه موسیقی") }
            }
        }
    }
}
