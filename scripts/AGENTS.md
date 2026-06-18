# Scripts guidance

## Purpose
This folder contains scripts that start and stop the local development stack.

## Expected files
- `start.ps1` and `stop.ps1` for Windows PowerShell.
- `start.sh` and `stop.sh` for Unix-like environments.

## Behavior
- The scripts should run the Docker-based stack in a predictable way.
- The Windows PowerShell scripts are the primary verification path for this repo.
- Scripts should print useful instructions, including the local URL to check after startup.

## Verification notes
- The start script should confirm the backend responds correctly after startup.
- The stop script should cleanly shut down the stack without leaving containers behind.