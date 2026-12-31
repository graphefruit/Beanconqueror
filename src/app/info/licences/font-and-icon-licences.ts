export interface Licence {
  readonly title: string;
  readonly link: string;
  /** HTML; the text of the licence as its project publishes it. */
  readonly description: string;
}

export const BARLOW_LICENCE: Licence = {
  title: 'Font Barlow Semi Condensed',
  link: 'https://github.com/jpt/barlow',
  description: `<p>Copyright 2017 The Barlow Project Authors (https://github.com/jpt/barlow)</p>

<p>This Font Software is licensed under the SIL Open Font License, Version 1.1.
This license is copied below, and is also available with a FAQ at:
http://scripts.sil.org/OFL</p>

<p><strong>SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007</strong></p>

<p><strong>PREAMBLE</strong><br>
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.</p>

<p>The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded,
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.</p>

<p><strong>DEFINITIONS</strong><br>
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.</p>

<p>"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).</p>

<p>"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).</p>

<p>"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.</p>

<p>"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.</p>

<p><strong>PERMISSION &amp; CONDITIONS</strong><br>
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:</p>

<p>1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.</p>

<p>2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.</p>

<p>3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.</p>

<p>4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.</p>

<p>5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.</p>

<p><strong>TERMINATION</strong><br>
This license becomes null and void if any of the above conditions are
not met.</p>

<p><strong>DISCLAIMER</strong><br>
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.</p>`,
};

/**
 * The icons `beanconqueror-nodo-*.svg` with the text of their repository and
 * that of the package `@nodo-icons/static` 0.2.0. The scale with a zero, a
 * triangle or two bars in place of its display is made from its kitchen-scale.
 */
export const NODO_LICENCE: Licence = {
  title: 'Nodo Icons',
  link: 'https://github.com/NodoIcons/nodoicons',
  description: `<p><strong>MIT License — Nodo Icons (free Linear style)</strong></p>

<p>Copyright (c) 2026 Nodo Icons</p>

<p>This license covers the code in this repository, the icons in icons/linear and
data/linear.json, and the names, categories and tags in data/index.json. It does NOT cover:<br>
- .github/cover.png and the "sample" entry of data/index.json, which show
Nodo Icons Pro styles (Nodo Icons Pro License Agreement, licenses/LICENSE-PRO.md);<br>
- the Nodo Icons name and logo.</p>

<p>Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:</p>

<p>The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.</p>

<p>THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.</p>

<p><strong>Nodo Icons Free — MIT License</strong></p>

<p>This license applies only to the <strong>Linear</strong> style of Nodo Icons (the packages
<code>@nodo-icons/react</code>, <code>@nodo-icons/vue</code>, <code>@nodo-icons/static</code> and every file in a
folder or archive named <code>linear</code>). All other styles are Nodo Icons Pro and are
licensed under the Nodo Icons Pro License Agreement (https://nodoicons.com/license/pro/), not under this license. Contact: hello@nodoicons.com</p>

<p>Copyright (c) 2026 Davide</p>

<p>Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:</p>

<p>The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.</p>

<p>THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.</p>`,
};

/** The files that are copied from it stand beside the ones the package brings. */
export const IONICONS_LICENCE: Licence = {
  title: 'Ionicons',
  link: 'https://github.com/ionic-team/ionicons',
  description: `<p>The MIT License (MIT)</p>

<p>Copyright (c) 2015-present Ionic (http://ionic.io/)</p>

<p>Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:</p>

<p>The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.</p>

<p>THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.</p>`,
};

/** Of `beanconqueror-iconoven-*.svg`. */
export const ICONOVEN_LICENCE: Licence = {
  title: 'IconOven Icons',
  link: 'https://iconoven.com/',
  description: `<p>IconOven Icons: Free (MIT)</p>

<p>Scope: the Stroke style of every IconOven icon, round and sharp corners, and
the free IconOven packages. The other 12 styles are Pro (see https://iconoven.com/licence/icons).
Brand logos are not covered here; they carry their own licence.</p>

<p>MIT License</p>

<p>Copyright (c) 2026 Appic Marketing LLC (IconOven)</p>

<p>Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:</p>

<p>The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.</p>

<p>THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.</p>`,
};
