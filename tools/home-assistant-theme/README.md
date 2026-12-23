# Family Hub theme for Home Assistant

`family-hub.yaml` makes Home Assistant's own screens (its app and web pages,
not the Hub's Home view, which already follows the Hub's Theme and Colors)
use the Hub's Tactile colors. It has a dark and a light mode, and Home
Assistant switches between them with the device, like the Hub's Auto.

It only changes how Home Assistant looks. Nothing in the Hub reads it.

## Install

1. In Home Assistant, open the **File editor** app (Settings → Apps; install
   it from the app store if it isn't there).
2. Open `configuration.yaml` and add this, unless a `frontend:` block with a
   `themes:` line is already there:

   ```yaml
   frontend:
     themes: !include_dir_merge_named themes
   ```

3. Make a folder named `themes` next to `configuration.yaml`, and a file in it
   named `family_hub.yaml`. Paste in the contents of `family-hub.yaml`.
4. Restart Home Assistant (Settings → System → the power icon → Restart).
   After the first time, a change to the theme file only needs Developer
   tools → Actions → `frontend.reload_themes`.
5. Open your profile (your name at the bottom of the sidebar), set **Theme**
   to **Family Hub** and leave Mode on Auto. Each Home Assistant user picks
   their own theme, so do this for each person who uses Home Assistant's app.

## Keeping it in step

The colors are copied from `hub-theme.css` by hand (Tactile's dark palette on
`:root` and its `body.light-mode` palette). If those change, update this file
and paste it into Home Assistant again.
