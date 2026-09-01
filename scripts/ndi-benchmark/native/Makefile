# VRS-178 NDI send/recv harness (throwaway). Requires NDI_SDK_DIR or ../vendor/ndi-sdk.
CXX ?= g++
ROOT := $(abspath ..)
SDK_DIR ?= $(abspath $(ROOT)/vendor/ndi-sdk)
UNAME_S := $(shell uname -s)
UNAME_M := $(shell uname -m)

ifeq ($(UNAME_S),Linux)
  ifeq ($(UNAME_M),x86_64)
    LIBDIR := $(SDK_DIR)/lib/x86_64-linux-gnu
  else ifeq ($(UNAME_M),aarch64)
    LIBDIR := $(SDK_DIR)/lib/aarch64-rpi4-linux-gnueabi
  else
    LIBDIR := $(SDK_DIR)/lib/x86_64-linux-gnu
  endif
  LIBS := -L$(LIBDIR) -lndi -ldl -lpthread
  RPATH := -Wl,-rpath,$(LIBDIR)
else ifeq ($(UNAME_S),Darwin)
  LIBDIR := $(SDK_DIR)/lib/macOS
  LIBS := -L$(LIBDIR) -lndi
  RPATH := -Wl,-rpath,$(LIBDIR)
else
  $(error Unsupported host OS for this Makefile — build on Windows with Visual Studio)
endif

CXXFLAGS := -O2 -std=c++17 -I$(SDK_DIR)/include -Wall -Wextra

.PHONY: all clean check-sdk

all: check-sdk versai_ndi_harness

check-sdk:
	@test -f "$(SDK_DIR)/include/Processing.NDI.Lib.h" || (echo "Missing NDI SDK at $(SDK_DIR). Run ../setup-sdk.sh or set NDI_SDK_DIR." >&2; exit 1)

versai_ndi_harness: versai_ndi_harness.cpp
	$(CXX) $(CXXFLAGS) -o $@ $< $(LIBS) $(RPATH)

clean:
	rm -f versai_ndi_harness *.o
