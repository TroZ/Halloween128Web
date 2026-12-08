SONGS FOR THE EXTENDED VERSION
==============================

The Extended version of Halloween 128 can play your own Halloween music in the
background while the pumpkin does its thing. Music is not included: put your
own songs in this folder.

1. Copy music files into this folder. Sub-folders are fine (for example one
   per album, or Monster Mashup/cd1 and Monster Mashup/cd2). Supported: MP3,
   M4A/AAC, OGG/Opus, FLAC, WAV, WebM.
   (Which ones play depends on your browser; MP3 and M4A play everywhere.)

2. Optionally, put short spooky sound effects in the ..\sfx folder. They can
   be played between songs (see the Playlist dialog).

3. Build the song list by running the script for your computer:

     Windows:  double-click  make-playlist.bat
     macOS:    double-click  make-playlist.command
               (the first time: right-click > Open, or in Terminal run
                chmod +x make-playlist.command)
     Linux:    python3 make-playlist.py

   This writes playlist.json and playlist.js, listing every song with its
   title, artist and album (read from the files' tags), and sfx.json and
   sfx.js in the sfx folder, listing the sound effects.

4. Open (or reload) extended/index.html. Use the Playlist button to choose
   which playlist plays and to change it:

     All Songs        every song
     Custom Playlist  starts empty; add the songs you want. This is the only
                      playlist saved in the browser.
     a folder name    every song in that folder (and its sub-folders); for
                      example "Monster Mashup" plays both cd1 and cd2.

   Changes to the other playlists last until the page is reloaded.

Run the script again whenever you add or remove songs or sound effects.

If there is no song list, the Extended version plays only its own C128 music.
