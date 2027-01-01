/**
 * Nombres en español de los ajustes de Nuvio (claves de NuvioMobile, *SettingsStorage.android.kt)
 * y opciones de las listas conocidas. Lo que no esté aquí se muestra con su nombre «humanizado».
 */
export const ETIQUETAS_NUVIO: Record<string, string> = {
  // Reproductor
  stream_reuse_last_link_enabled: 'Reusar el último enlace', stream_reuse_last_link_cache_hours: 'Horas que se recuerda el último enlace',
  preferred_audio_language: 'Idioma de audio preferido', secondary_preferred_audio_language: 'Segundo idioma de audio',
  preferred_subtitle_language: 'Idioma de subtítulos preferido', secondary_preferred_subtitle_language: 'Segundo idioma de subtítulos',
  subtitle_font_size_sp: 'Tamaño de los subtítulos', subtitle_text_color: 'Color del texto de subtítulos', subtitle_background_color: 'Fondo de subtítulos',
  subtitle_outline_enabled: 'Contorno en subtítulos', subtitle_outline_color: 'Color del contorno', subtitle_outline_width: 'Grosor del contorno',
  subtitle_bold: 'Subtítulos en negritas', subtitle_bottom_offset: 'Altura de los subtítulos', subtitle_strip_sdh: 'Quitar textos para sordos (SDH)',
  subtitle_use_forced_subtitles: 'Usar subtítulos forzados', subtitle_show_only_preferred_languages: 'Solo subtítulos en mis idiomas',
  subtitle_appearance: 'Apariencia de subtítulos', subtitle_ass_style: 'Estilo de subtítulos ASS', use_libass: 'Usar libass (subtítulos ASS)',
  libass_render_mode: 'Modo de dibujo libass', libass_render_scale: 'Escala libass', libass_render_type: 'Tipo de dibujo libass',
  resize_mode: 'Ajuste de imagen', night_mode: 'Modo nocturno', playback_brightness: 'Brillo al reproducir',
  hold_to_speed_enabled: 'Mantener presionado para acelerar', hold_to_speed_value: 'Velocidad al mantener presionado',
  touch_gestures_enabled: 'Gestos táctiles', pause_overlay_enabled: 'Información al pausar', show_loading_overlay: 'Pantalla de carga',
  show_player_loading_status: 'Estado de carga en el reproductor', show_parental_guide: 'Guía parental', chapter_title_enabled: 'Título del capítulo',
  use_legacy_player_layout: 'Diseño anterior del reproductor', still_watching_enabled: 'Preguntar «¿Sigues viendo?»',
  still_watching_episode_threshold: 'Episodios antes de preguntar', skip_intro_enabled: 'Saltar intro', intro_submit_enabled: 'Enviar marcas de intro',
  animeskip_enabled: 'Usar AnimeSkip', auto_skip_segment_types: 'Saltar automáticamente', auto_skip_movie_credits: 'Saltar créditos de películas',
  auto_skip_post_credits: 'Saltar escenas poscréditos', next_episode_threshold_mode: 'Cuándo ofrecer el siguiente episodio',
  next_episode_threshold_percent_v2: 'Porcentaje para el siguiente episodio', next_episode_threshold_minutes_before_end_v2: 'Minutos antes del final',
  preload_next_episode_sources: 'Precargar el siguiente episodio', stream_auto_play_mode: 'Reproducción automática',
  stream_auto_play_source: 'Fuentes para reproducción automática', stream_auto_play_regex: 'Filtro (regex) de reproducción automática',
  stream_auto_play_selected_addons: 'Addons para reproducción automática', stream_auto_play_selected_plugins: 'Plugins para reproducción automática',
  stream_auto_play_timeout_seconds: 'Espera de reproducción automática (s)', stream_auto_play_next_episode_enabled: 'Siguiente episodio automático',
  stream_auto_play_next_episode_fallback_enabled: 'Otra versión si falla el siguiente episodio', stream_auto_play_prefer_binge_group: 'Preferir la misma versión en la serie',
  stream_auto_play_reuse_binge_group: 'Reusar la misma versión en la serie', stream_auto_play_fallback_on_failure: 'Probar otra versión si falla',
  stream_auto_play_fallback_max_sources: 'Máximo de versiones a probar', stream_auto_play_fallback_startup_timeout_seconds: 'Espera al arrancar antes de cambiar (s)',
  android_playback_engine: 'Motor de reproducción', auto_switch_playback_engine_on_error: 'Cambiar de motor si falla', decoder_priority: 'Prioridad del decodificador',
  tunneling_enabled: 'Túnel de video', map_dv7_to_hevc: 'Dolby Vision 7 como HEVC', android_exo_chapters_enabled: 'Capítulos en ExoPlayer',
  exo_native_memory_enabled: 'Memoria nativa de ExoPlayer', android_libmpv_hardware_decoding_enabled: 'Decodificación por hardware (libmpv)',
  android_libmpv_video_output: 'Salida de video (libmpv)', android_libmpv_yuv420p_enabled: 'Forzar YUV420P (libmpv)',
  external_player_enabled: 'Reproductor externo', external_player_id: 'Reproductor externo elegido', external_player_forward_subtitles: 'Pasar subtítulos al reproductor externo',
  external_player_send_skip_segments: 'Pasar marcas de salto al reproductor externo', audio_amplification_db: 'Amplificación de audio (dB)',
  persist_audio_amplification: 'Recordar la amplificación', audio_output_channels: 'Canales de salida de audio', downmix_enabled: 'Mezclar a estéreo',
  center_mix_level_db: 'Nivel del canal central (dB)', maintain_original_audio_on_downmix: 'Conservar audio original al mezclar',
  remember_audio_delay_per_device: 'Recordar el retraso de audio por aparato', buffer_engine_enabled: 'Búfer propio',
  min_buffer_ms: 'Búfer mínimo (ms)', max_buffer_ms: 'Búfer máximo (ms)', buffer_for_playback_ms: 'Búfer para empezar (ms)',
  buffer_for_playback_after_rebuffer_ms: 'Búfer tras una pausa de carga (ms)', back_buffer_duration_ms: 'Búfer hacia atrás (ms)',
  target_buffer_size_mb: 'Tamaño del búfer (MB)', vod_cache_enabled: 'Caché de video', vod_cache_size_mb: 'Tamaño de la caché (MB)', vod_cache_size_mode: 'Modo de la caché',
  // Apariencia
  selected_theme: 'Tema', amoled_enabled: 'Negro puro (AMOLED)', selected_app_language: 'Idioma de la app', nav_bar_style: 'Estilo de la barra',
  nav_bar_glow_enabled: 'Brillo en la barra', liquid_glass_native_tab_bar_enabled: 'Barra de vidrio (iOS)', custom_theme_colors: 'Colores del tema propio',
  // Insignias
  show_addon_logo: 'Logo del addon', show_badges_in_player: 'Insignias en el reproductor', show_file_size_badges: 'Insignia de tamaño',
  stream_background_mode: 'Fondo de las versiones', stream_badge_placement: 'Lugar de las insignias', stream_badge_rules: 'Reglas de insignias',
  debrid_stream_badge_rules: 'Reglas de insignias de debrid', player_badge_source: 'Origen de insignias en el reproductor',
  // TMDB / MDBList
  tmdb_enabled: 'Usar TMDB', tmdb_language: 'Idioma de TMDB', tmdb_use_artwork: 'Arte', tmdb_use_basic_info: 'Datos básicos', tmdb_use_collections: 'Colecciones',
  tmdb_use_credits: 'Reparto', tmdb_use_details: 'Detalles', tmdb_use_episodes: 'Episodios', tmdb_use_more_like_this: 'Parecidos', tmdb_use_networks: 'Cadenas',
  tmdb_use_productions: 'Productoras', tmdb_use_season_posters: 'Pósters de temporada', tmdb_use_trailers: 'Tráileres',
  mdblist_enabled: 'Usar MDBList', mdblist_show_on_hero: 'Calificaciones en la portada', mdblist_use_audience: 'Público', mdblist_use_imdb: 'IMDb',
  mdblist_use_letterboxd: 'Letterboxd', mdblist_use_mal: 'MyAnimeList', mdblist_use_metacritic: 'Metacritic', mdblist_use_tmdb: 'TMDB',
  mdblist_use_tomatoes: 'Rotten Tomatoes', mdblist_use_trakt: 'Trakt',
  // Debrid
  debrid_enabled: 'Usar debrid', debrid_cloud_library_enabled: 'Biblioteca en la nube', debrid_instant_playback_preparation_limit: 'Versiones a preparar',
  debrid_preferred_resolver_provider_id: 'Servicio preferido', debrid_stream_codec_filter: 'Filtro de códec', debrid_stream_dolby_vision_filter: 'Filtro Dolby Vision',
  debrid_stream_hdr_filter: 'Filtro HDR', debrid_stream_max_results: 'Máximo de resultados', debrid_stream_minimum_quality: 'Calidad mínima',
  debrid_stream_name_template: 'Plantilla del nombre', debrid_stream_description_template: 'Plantilla de la descripción', debrid_stream_preferences: 'Preferencias',
  debrid_stream_sort_mode: 'Orden',
  // Otros
  comments_enabled: 'Comentarios de Trakt', episode_release_alerts_enabled: 'Avisos de episodios nuevos', episodeReleaseAlertsEnabled: 'Avisos de episodios nuevos',
  custom_poster_url_pattern: 'Patrón de pósters', custom_poster_enabled_screens: 'Pantallas con pósters propios', enabled: 'Activado',
};

/** Opciones conocidas para valores de texto (valor → nombre). */
export const OPCIONES_NUVIO: Record<string, [string, string][]> = {
  selected_theme: [['GOLD', 'Dorado'], ['JADE', 'Jade'], ['ROSE_GOLD', 'Oro rosa'], ['ARCTIC_BLUE', 'Azul ártico'], ['GRAPHITE', 'Grafito'], ['CRIMSON', 'Carmesí'],
    ['OCEAN', 'Océano'], ['VIOLET', 'Violeta'], ['EMERALD', 'Esmeralda'], ['AMBER', 'Ámbar'], ['ROSE', 'Rosa'], ['WHITE', 'Blanco'], ['CUSTOM', 'Propio']],
  stream_auto_play_mode: [['MANUAL', 'Manual (elijo yo)'], ['FIRST_STREAM', 'La primera versión'], ['REGEX_MATCH', 'La primera que cumpla el filtro']],
  stream_auto_play_source: [['ALL_SOURCES', 'Todas las fuentes'], ['INSTALLED_ADDONS_ONLY', 'Solo addons instalados'], ['ENABLED_PLUGINS_ONLY', 'Solo plugins activos']],
  next_episode_threshold_mode: [['PERCENTAGE', 'Por porcentaje'], ['MINUTES_BEFORE_END', 'Minutos antes del final']],
  resize_mode: [['Fit', 'Ajustar'], ['Fill', 'Llenar'], ['Zoom', 'Acercar']],
  android_playback_engine: [['Auto', 'Automático'], ['ExoPlayer', 'ExoPlayer'], ['Libmpv', 'libmpv']],
};

/** Claves con llaves o cuentas: nunca se muestran ni se copian desde el panel. */
export const esSecretoNuvio = (k: string) => /api_key|_key$|client_id|token|password|secret|authorization/i.test(k);
