// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
// The same tests on a host where ToneStrokes is missing, so that every stroke
// goes through the SDK as it did before 1.4.0.
process.env.SDK_ONLY='1';
require('./native.test.cjs');
