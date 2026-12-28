# Step 3 build-check stub for packages/engine-core.
# Builds natively (no Emscripten required) and, under Emscripten, compiles
# the same translation units toward WASM once the real core lands.
# CI does NOT run CMake yet (no C++ toolchain pinned); the native
# build-check below is a local/manual gate only — see README.md.
cmake_minimum_required(VERSION 3.20)
project(engine-core VERSION 0.1.0 LANGUAGES CXX)

add_library(engine-core src/sim.types.cpp src/sim.abi.cpp)
target_compile_features(engine-core PUBLIC cxx_std_20)
target_include_directories(engine-core PUBLIC src)

if(EMSCRIPTEN)
    # Future: MODULARIZE=1, EXPORTED_FUNCTIONS for the flat C ABI.
    # Nothing Emscripten-specific is linked in this stub pass.
    message(STATUS "engine-core: Emscripten build (stub) — ABI export wiring lands with the real core")
else()
    enable_testing()
    add_executable(engine-core-build-check src/sim.build-check.cpp)
    target_link_libraries(engine-core-build-check PRIVATE engine-core)
    add_test(NAME engine-core-build-check COMMAND engine-core-build-check)
endif()
