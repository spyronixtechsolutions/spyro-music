#!/bin/sh
# Publish the web app to GitHub Pages: the TV and phone pick it up the next time the app opens.
cd "$(dirname "$0")" || exit 1
git add -A
git -c user.name="Spyronix" -c user.email="noreply@spyronix.local" commit -qm "${1:-Update Spyro Music}" || echo "nothing new to commit"
git push -q origin main && echo "Published. Restart the app on the TV or phone to get it."
