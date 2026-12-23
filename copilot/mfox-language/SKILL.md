---
name: mfox-language
description: Complete documentation of the mfox language (.mfox files): syntax, types, classes, errors T!, null T?, f-strings, and the standard library (io, os, math, time, random, json, thread, net). Use it to write, fix or explain mfox code, or to check a function of the standard library.
---
# mfox: the complete documentation

mfox is a compiled, statically typed language that looks like Python but is **not** Python: braces, `;`, conditions between parentheses, declared types, errors in the type (`T!`), no exceptions.

The complete documentation (guide, reference, standard library) is in [reference.md](reference.md). Each page starts with a line `@page id | group | title`. The ```mfox run blocks are complete, checked programs, and the ```out block that follows shows their exact output.

Before using a function of the standard library, check its name and signature in reference.md (the std-* pages). Do not invent functions from Python.
