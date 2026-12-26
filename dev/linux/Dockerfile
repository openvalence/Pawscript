# The Linux build of Pawscript (paw-vdb3): Ubuntu 22.04, the oldest glibc (2.35) the packages support, as Phosphor's CI does.
# dev/linux/README.md has the commands.
FROM ubuntu:22.04
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      build-essential ca-certificates curl file git pkg-config xz-utils patchelf desktop-file-utils \
      libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev libssl-dev libudev-dev libusb-1.0-0-dev libdbus-1-dev \
      gstreamer1.0-plugins-base gstreamer1.0-plugins-good gstreamer1.0-plugins-bad gstreamer1.0-libav gstreamer1.0-gl \
      ffmpeg xvfb xdotool x11-utils imagemagick openbox dbus-x11 python3 webkit2gtk-driver fonts-dejavu-core trash-cli zenity xdg-utils \
    && rm -rf /var/lib/apt/lists/*
RUN curl -fsSL https://nodejs.org/dist/v26.3.0/node-v26.3.0-linux-x64.tar.xz | tar -xJ -C /usr/local --strip-components=1
ENV RUSTUP_HOME=/opt/rustup CARGO_HOME=/opt/cargo PATH=/opt/cargo/bin:$PATH
RUN curl -fsSL https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain 1.97.1 && chmod -R a+rwX /opt/cargo /opt/rustup
WORKDIR /w
