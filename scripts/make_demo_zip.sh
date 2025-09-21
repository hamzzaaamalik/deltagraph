#!/usr/bin/env bash
set -e

SCRIPT_DIR=$(dirname "$0")
REPO_DIR=$(realpath "$SCRIPT_DIR/../demo-repo")
OUTPUT_DIR="/mnt/user-data/outputs"

# Create output directory if it doesn't exist
mkdir -p "$OUTPUT_DIR"

# Create a temporary directory for the zip contents
TEMP_DIR=$(mktemp -d)
echo "Created temp directory: $TEMP_DIR"

# Copy repo content to temp directory
cp -r "$REPO_DIR"/* "$TEMP_DIR"/

echo "Copied repo content to temp directory"

# Create the zip file
cd "$TEMP_DIR"
zip -r "$OUTPUT_DIR/demo.zip" .

echo "Created demo.zip at $OUTPUT_DIR/demo.zip"

# Cleanup
rm -rf "$TEMP_DIR"