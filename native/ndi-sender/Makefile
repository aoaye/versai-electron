# VersAI production NDI sender (VRS-179). Requires NDI SDK (same layout as scripts/ndi-benchmark).
CXX ?= g++
ROOT := $(abspath ../..)
SDK_DIR ?= $(abspath $(ROOT)/scripts/ndi-benchmark/vendor/ndi-sdk)
UNAME_S := $(shell uname -s)
UNAME_M := $(shell uname -m)

ifeq ($(UNAME_S),Linux)
  ifeq ($(UNAME_M),x86_64)
    LIBDIR := $(SDK_DIR)/lib/x86_64-linux-gnu
  else
    LIBDIR := $(SDK_DIR)/lib/x86_64-linux-gnu
  endif
  LIBS := -L$(LIBDIR) -lndi -ldl -lpthread
  # Packaged runtime places libndi next to the binary.
  RPATH := -Wl,-rpath,'$$ORIGIN'
else
  $(error VRS-179 ships linux/x64 only — build on Linux x86_64)
endif

CXXFLAGS := -O2 -std=c++17 -I$(SDK_DIR)/include -Wall -Wextra

.PHONY: all clean check-sdk package-runtime

all: check-sdk versai_ndi_sender

check-sdk:
	@test -f "$(SDK_DIR)/include/Processing.NDI.Lib.h" || (echo "Missing NDI SDK at $(SDK_DIR). Run scripts/ndi-benchmark/setup-sdk.sh" >&2; exit 1)

versai_ndi_sender: versai_ndi_sender.cpp
	$(CXX) $(CXXFLAGS) -o $@ $< $(LIBS) $(RPATH)

OUT_DIR ?= $(ROOT)/resources/ndi/linux-x64

package-runtime: all
	mkdir -p "$(OUT_DIR)"
	cp -f versai_ndi_sender "$(OUT_DIR)/"
	cp -f "$(LIBDIR)/libndi.so.6.3.2" "$(OUT_DIR)/libndi.so.6.3.2"
	ln -sfn libndi.so.6.3.2 "$(OUT_DIR)/libndi.so.6"
	ln -sfn libndi.so.6.3.2 "$(OUT_DIR)/libndi.so"
	chmod +x "$(OUT_DIR)/versai_ndi_sender"

clean:
	rm -f versai_ndi_sender *.o
