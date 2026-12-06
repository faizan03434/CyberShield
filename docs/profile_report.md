# CyberShield — UNSW-NB15 Dataset Profile Report

Generated: 2026-12-06 11:11 UTC  
Chunk size: 200,000 rows  
Column source: `data\unsw\NUSW-NB15_features.csv`

---

## UNSW-NB15_1.csv

| Metric | Value |
|--------|-------|
| Row count | 700,001 |
| stime range | 2015-01-22 11:49:37 UTC → 2015-01-22 19:44:02 UTC |
| ltime range | 2015-01-22 11:50:14 UTC → 2015-01-22 19:44:02 UTC |
| Non-integer sport/dsport rows | 71 |
| Elapsed | 15.62s |

### Columns with nulls

| Column | Null count |
|--------|-----------|
| `attack_cat` | 677,786 |

### Protocol distribution

| Protocol | Count |
|----------|-------|
| `tcp` | 494,737 |
| `udp` | 195,479 |
| `arp` | 4,062 |
| `ospf` | 2,116 |
| `unas` | 1,442 |
| `icmp` | 150 |
| `sctp` | 112 |
| `any` | 42 |
| `sep` | 34 |
| `mobile` | 28 |
| `swipe` | 28 |
| `pim` | 28 |
| `rsvp` | 28 |
| `gre` | 28 |
| `sun-nd` | 28 |
| `ipv6` | 26 |
| `igmp` | 16 |
| `st2` | 14 |
| `emcon` | 14 |
| `cbt` | 14 |
| `ipnip` | 14 |
| `ggp` | 14 |
| `egp` | 14 |
| `prm` | 14 |
| `trunk-1` | 14 |
| `bbn-rcc` | 14 |
| `chaos` | 14 |
| `pup` | 14 |
| `hmp` | 14 |
| `mux` | 14 |
| `dcn` | 14 |
| `leaf-1` | 14 |
| `leaf-2` | 14 |
| `xns-idp` | 14 |
| `trunk-2` | 14 |
| `nvp` | 14 |
| `igp` | 14 |
| `argus` | 14 |
| `ip` | 14 |
| `ipv6-route` | 14 |
| `sdrp` | 14 |
| `rdp` | 14 |
| `irtp` | 14 |
| `3pc` | 14 |
| `iso-tp4` | 14 |
| `mfe-nsp` | 14 |
| `netblt` | 14 |
| `tp++` | 14 |
| `ddp` | 14 |
| `idpr-cmtp` | 14 |
| `il` | 14 |
| `idrp` | 14 |
| `xtp` | 14 |
| `idpr` | 14 |
| `merit-inp` | 14 |
| `cftp` | 14 |
| `tlsp` | 14 |
| `ipv6-frag` | 14 |
| `mhrp` | 14 |
| `i-nlsp` | 14 |
| `narp` | 14 |
| `ipv6-no` | 14 |
| `bna` | 14 |
| `kryptolan` | 14 |
| `sat-expak` | 14 |
| `skip` | 14 |
| `ipv6-opts` | 14 |
| `rvd` | 14 |
| `ipcv` | 14 |
| `ippc` | 14 |
| `xnet` | 14 |
| `pnni` | 14 |
| `ifmp` | 14 |
| `qnx` | 14 |
| `sat-mon` | 14 |
| `cpnx` | 14 |
| `cphb` | 14 |
| `wsn` | 14 |
| `visa` | 14 |
| `br-sat-mon` | 14 |
| `wb-mon` | 14 |
| `wb-expak` | 14 |
| `iso-ip` | 14 |
| `secure-vmtp` | 14 |
| `vmtp` | 14 |
| `vines` | 14 |
| `pvp` | 14 |
| `nsfnet-igp` | 14 |
| `dgp` | 14 |
| `tcf` | 14 |
| `eigrp` | 14 |
| `sprite-rpc` | 14 |
| `larp` | 14 |
| `mtp` | 14 |
| `ax.25` | 14 |
| `ipip` | 14 |
| `micp` | 14 |
| `aes-sp3-d` | 14 |
| `encap` | 14 |
| `etherip` | 14 |
| `pri-enc` | 14 |
| `gmtp` | 14 |
| `ttp` | 14 |
| `srp` | 14 |
| `stp` | 14 |
| `uti` | 14 |
| `aris` | 14 |
| `scps` | 14 |
| `snp` | 14 |
| `ipcomp` | 14 |
| `a/n` | 14 |
| `ipx-n-ip` | 14 |
| `vrrp` | 14 |
| `zero` | 14 |
| `pgm` | 14 |
| `iatp` | 14 |
| `ddx` | 14 |
| `l2tp` | 14 |
| `compaq-peer` | 14 |
| `isis` | 14 |
| `crudp` | 14 |
| `sps` | 14 |
| `smp` | 14 |
| `ptp` | 14 |
| `fire` | 14 |
| `crtp` | 14 |
| `sm` | 14 |
| `pipe` | 14 |
| `iplt` | 14 |
| `fc` | 14 |
| `sccopmce` | 14 |
| `ib` | 14 |
| `udt` | 4 |
| `esp` | 2 |
| `rtp` | 1 |

### Label distribution _(evaluation only)_

| Label | Count |
|-------|-------|
| `0` | 677,786 |
| `1` | 22,215 |

### Attack-category distribution _(evaluation only)_

| Category | Count |
|----------|-------|
| `(null)` | 677,786 |
| `Generic` | 7,522 |
| `Exploits` | 5,409 |
| `Fuzzers` | 5,051 |
| `Reconnaissance` | 1,759 |
| `DoS` | 1,167 |
| `Backdoors` | 534 |
| `Analysis` | 526 |
| `Shellcode` | 223 |
| `Worms` | 24 |

---

## UNSW-NB15_2.csv

| Metric | Value |
|--------|-------|
| Row count | 700,001 |
| stime range | 2015-01-22 19:43:15 UTC → 2015-02-18 03:45:29 UTC |
| ltime range | 2015-01-22 19:44:02 UTC → 2015-02-18 03:45:29 UTC |
| Non-integer sport/dsport rows | 61 |
| Elapsed | 10.37s |

### Columns with nulls

| Column | Null count |
|--------|-----------|
| `attack_cat` | 647,252 |
| `is_ftp_login` | 307,038 |
| `ct_ftp_cmd` | 307,038 |
| `ct_flw_http_mthd` | 285,256 |

### Protocol distribution

| Protocol | Count |
|----------|-------|
| `tcp` | 455,086 |
| `udp` | 228,563 |
| `unas` | 4,920 |
| `arp` | 3,361 |
| `ospf` | 2,215 |
| `sctp` | 343 |
| `any` | 123 |
| `icmp` | 91 |
| `gre` | 88 |
| `ipv6` | 82 |
| `rsvp` | 82 |
| `swipe` | 64 |
| `mobile` | 64 |
| `sun-nd` | 64 |
| `pim` | 64 |
| `sep` | 62 |
| `ip` | 41 |
| `st2` | 41 |
| `ggp` | 41 |
| `nvp` | 41 |
| `pup` | 41 |
| `emcon` | 41 |
| `igp` | 41 |
| `argus` | 41 |
| `bbn-rcc` | 41 |
| `egp` | 41 |
| `ipnip` | 41 |
| `leaf-1` | 41 |
| `irtp` | 41 |
| `hmp` | 41 |
| `prm` | 41 |
| `trunk-1` | 41 |
| `trunk-2` | 41 |
| `xns-idp` | 41 |
| `leaf-2` | 41 |
| `netblt` | 41 |
| `mfe-nsp` | 41 |
| `rdp` | 41 |
| `iso-tp4` | 41 |
| `xnet` | 41 |
| `cbt` | 41 |
| `dcn` | 41 |
| `chaos` | 41 |
| `bna` | 41 |
| `i-nlsp` | 41 |
| `merit-inp` | 41 |
| `ddp` | 41 |
| `idpr-cmtp` | 41 |
| `xtp` | 41 |
| `3pc` | 41 |
| `il` | 41 |
| `tp++` | 41 |
| `sdrp` | 41 |
| `ipv6-frag` | 41 |
| `idrp` | 41 |
| `ipv6-route` | 41 |
| `mhrp` | 41 |
| `idpr` | 41 |
| `ipv6-opts` | 41 |
| `cftp` | 41 |
| `skip` | 41 |
| `tlsp` | 41 |
| `ipv6-no` | 41 |
| `narp` | 41 |
| `kryptolan` | 41 |
| `rvd` | 41 |
| `sat-expak` | 41 |
| `ippc` | 41 |
| `visa` | 41 |
| `sat-mon` | 41 |
| `cpnx` | 41 |
| `mux` | 41 |
| `pnni` | 41 |
| `aris` | 41 |
| `cphb` | 41 |
| `ipcv` | 41 |
| `pvp` | 41 |
| `br-sat-mon` | 41 |
| `wsn` | 41 |
| `iso-ip` | 41 |
| `wb-expak` | 41 |
| `vmtp` | 41 |
| `secure-vmtp` | 41 |
| `ttp` | 41 |
| `vines` | 41 |
| `nsfnet-igp` | 41 |
| `wb-mon` | 41 |
| `eigrp` | 41 |
| `tcf` | 41 |
| `sprite-rpc` | 41 |
| `larp` | 41 |
| `mtp` | 41 |
| `ipip` | 41 |
| `ax.25` | 41 |
| `aes-sp3-d` | 41 |
| `micp` | 41 |
| `encap` | 41 |
| `etherip` | 41 |
| `pri-enc` | 41 |
| `gmtp` | 41 |
| `ifmp` | 41 |
| `dgp` | 41 |
| `srp` | 41 |
| `uti` | 41 |
| `scps` | 41 |
| `qnx` | 41 |
| `ipcomp` | 41 |
| `snp` | 41 |
| `compaq-peer` | 41 |
| `a/n` | 41 |
| `pgm` | 41 |
| `vrrp` | 41 |
| `l2tp` | 41 |
| `zero` | 41 |
| `ddx` | 41 |
| `iatp` | 41 |
| `stp` | 41 |
| `ipx-n-ip` | 41 |
| `crudp` | 41 |
| `sccopmce` | 41 |
| `smp` | 41 |
| `sm` | 41 |
| `ptp` | 41 |
| `fire` | 41 |
| `crtp` | 41 |
| `isis` | 41 |
| `sps` | 41 |
| `fc` | 41 |
| `pipe` | 41 |
| `iplt` | 41 |
| `ib` | 41 |
| `igmp` | 10 |
| `udt` | 2 |
| `rtp` | 2 |

### Label distribution _(evaluation only)_

| Label | Count |
|-------|-------|
| `0` | 647,252 |
| `1` | 52,749 |

### Attack-category distribution _(evaluation only)_

| Category | Count |
|----------|-------|
| `(null)` | 647,252 |
| `Generic` | 27,883 |
| `Exploits` | 11,103 |
| `Fuzzers` | 4,668 |
| `DoS` | 4,637 |
| `Reconnaissance` | 3,116 |
| `Analysis` | 608 |
| `Backdoor` | 370 |
| `Shellcode` | 324 |
| `Worms` | 40 |

---

## UNSW-NB15_3.csv

| Metric | Value |
|--------|-------|
| Row count | 700,001 |
| stime range | 2015-02-18 03:44:59 UTC → 2015-02-18 09:00:09 UTC |
| ltime range | 2015-02-18 03:45:29 UTC → 2015-02-18 09:00:09 UTC |
| Non-integer sport/dsport rows | 105 |
| Elapsed | 10.24s |

### Columns with nulls

| Column | Null count |
|--------|-----------|
| `is_ftp_login` | 689,429 |
| `ct_ftp_cmd` | 689,429 |
| `ct_flw_http_mthd` | 656,405 |
| `attack_cat` | 542,576 |

### Protocol distribution

| Protocol | Count |
|----------|-------|
| `udp` | 354,282 |
| `tcp` | 330,380 |
| `unas` | 5,160 |
| `ospf` | 1,963 |
| `arp` | 1,546 |
| `sctp` | 601 |
| `icmp` | 166 |
| `any` | 129 |
| `swipe` | 106 |
| `sun-nd` | 106 |
| `pim` | 106 |
| `mobile` | 106 |
| `sep` | 104 |
| `gre` | 103 |
| `ipv6` | 86 |
| `rsvp` | 86 |
| `ip` | 43 |
| `emcon` | 43 |
| `bbn-rcc` | 43 |
| `chaos` | 43 |
| `egp` | 43 |
| `st2` | 43 |
| `ipnip` | 43 |
| `cbt` | 43 |
| `ggp` | 43 |
| `irtp` | 43 |
| `mux` | 43 |
| `dcn` | 43 |
| `hmp` | 43 |
| `prm` | 43 |
| `trunk-1` | 43 |
| `trunk-2` | 43 |
| `xns-idp` | 43 |
| `iso-tp4` | 43 |
| `leaf-1` | 43 |
| `leaf-2` | 43 |
| `rdp` | 43 |
| `nvp` | 43 |
| `igp` | 43 |
| `pup` | 43 |
| `argus` | 43 |
| `bna` | 43 |
| `mfe-nsp` | 43 |
| `netblt` | 43 |
| `merit-inp` | 43 |
| `ddp` | 43 |
| `3pc` | 43 |
| `idpr` | 43 |
| `il` | 43 |
| `tp++` | 43 |
| `idpr-cmtp` | 43 |
| `ipv6-route` | 43 |
| `ipv6-frag` | 43 |
| `sdrp` | 43 |
| `idrp` | 43 |
| `xtp` | 43 |
| `ipv6-no` | 43 |
| `mhrp` | 43 |
| `i-nlsp` | 43 |
| `narp` | 43 |
| `tlsp` | 43 |
| `skip` | 43 |
| `kryptolan` | 43 |
| `ipv6-opts` | 43 |
| `cftp` | 43 |
| `sat-expak` | 43 |
| `rvd` | 43 |
| `ippc` | 43 |
| `sat-mon` | 43 |
| `xnet` | 43 |
| `cpnx` | 43 |
| `visa` | 43 |
| `ipcv` | 43 |
| `wsn` | 43 |
| `br-sat-mon` | 43 |
| `pvp` | 43 |
| `cphb` | 43 |
| `wb-mon` | 43 |
| `iso-ip` | 43 |
| `wb-expak` | 43 |
| `secure-vmtp` | 43 |
| `vmtp` | 43 |
| `ttp` | 43 |
| `vines` | 43 |
| `dgp` | 43 |
| `eigrp` | 43 |
| `tcf` | 43 |
| `larp` | 43 |
| `sprite-rpc` | 43 |
| `ax.25` | 43 |
| `ipip` | 43 |
| `mtp` | 43 |
| `aes-sp3-d` | 43 |
| `etherip` | 43 |
| `micp` | 43 |
| `encap` | 43 |
| `pri-enc` | 43 |
| `gmtp` | 43 |
| `ifmp` | 43 |
| `nsfnet-igp` | 43 |
| `srp` | 43 |
| `pnni` | 43 |
| `scps` | 43 |
| `aris` | 43 |
| `qnx` | 43 |
| `ipcomp` | 43 |
| `snp` | 43 |
| `a/n` | 43 |
| `ipx-n-ip` | 43 |
| `vrrp` | 43 |
| `pgm` | 43 |
| `l2tp` | 43 |
| `zero` | 43 |
| `ddx` | 43 |
| `iatp` | 43 |
| `compaq-peer` | 43 |
| `crtp` | 43 |
| `stp` | 43 |
| `smp` | 43 |
| `uti` | 43 |
| `ptp` | 43 |
| `fire` | 43 |
| `isis` | 43 |
| `sm` | 43 |
| `pipe` | 43 |
| `crudp` | 43 |
| `iplt` | 43 |
| `sccopmce` | 43 |
| `fc` | 43 |
| `sps` | 43 |
| `ib` | 43 |
| `igmp` | 22 |
| `udt` | 2 |
| `rtp` | 2 |

### Label distribution _(evaluation only)_

| Label | Count |
|-------|-------|
| `0` | 542,576 |
| `1` | 157,425 |

### Attack-category distribution _(evaluation only)_

| Category | Count |
|----------|-------|
| `(null)` | 542,576 |
| `Generic` | 118,198 |
| `Exploits` | 16,574 |
| `Fuzzers` | 9,137 |
| `DoS` | 5,642 |
| `Reconnaissance` | 5,582 |
| `Analysis` | 873 |
| `Backdoor` | 759 |
| `Shellcode` | 593 |
| `Worms` | 67 |

---

## UNSW-NB15_4.csv

| Metric | Value |
|--------|-------|
| Row count | 440,044 |
| stime range | 2015-02-18 08:59:44 UTC → 2015-02-18 12:21:08 UTC |
| ltime range | 2015-02-18 09:00:09 UTC → 2015-02-18 12:21:09 UTC |
| Non-integer sport/dsport rows | 75 |
| Elapsed | 7.18s |

### Columns with nulls

| Column | Null count |
|--------|-----------|
| `is_ftp_login` | 433,412 |
| `ct_ftp_cmd` | 433,412 |
| `ct_flw_http_mthd` | 406,484 |
| `attack_cat` | 351,150 |

### Protocol distribution

| Protocol | Count |
|----------|-------|
| `tcp` | 214,871 |
| `udp` | 212,111 |
| `unas` | 4,680 |
| `ospf` | 1,504 |
| `arp` | 1,095 |
| `sctp` | 469 |
| `any` | 117 |
| `icmp` | 117 |
| `gre` | 105 |
| `rsvp` | 78 |
| `ipv6` | 78 |
| `swipe` | 64 |
| `mobile` | 64 |
| `sun-nd` | 64 |
| `pim` | 64 |
| `sep` | 60 |
| `ipnip` | 39 |
| `ggp` | 39 |
| `nvp` | 39 |
| `pup` | 39 |
| `emcon` | 39 |
| `igp` | 39 |
| `st2` | 39 |
| `argus` | 39 |
| `egp` | 39 |
| `ip` | 39 |
| `leaf-2` | 39 |
| `leaf-1` | 39 |
| `dcn` | 39 |
| `hmp` | 39 |
| `prm` | 39 |
| `xns-idp` | 39 |
| `trunk-1` | 39 |
| `trunk-2` | 39 |
| `iso-tp4` | 39 |
| `netblt` | 39 |
| `irtp` | 39 |
| `rdp` | 39 |
| `xnet` | 39 |
| `cbt` | 39 |
| `mux` | 39 |
| `bbn-rcc` | 39 |
| `mhrp` | 39 |
| `bna` | 39 |
| `merit-inp` | 39 |
| `mfe-nsp` | 39 |
| `idpr-cmtp` | 39 |
| `3pc` | 39 |
| `idpr` | 39 |
| `il` | 39 |
| `tp++` | 39 |
| `ddp` | 39 |
| `sdrp` | 39 |
| `ipv6-frag` | 39 |
| `ipv6-route` | 39 |
| `idrp` | 39 |
| `xtp` | 39 |
| `ipv6-no` | 39 |
| `ipv6-opts` | 39 |
| `i-nlsp` | 39 |
| `skip` | 39 |
| `tlsp` | 39 |
| `narp` | 39 |
| `kryptolan` | 39 |
| `ippc` | 39 |
| `sat-expak` | 39 |
| `cftp` | 39 |
| `rvd` | 39 |
| `sat-mon` | 39 |
| `visa` | 39 |
| `chaos` | 39 |
| `pnni` | 39 |
| `aris` | 39 |
| `cpnx` | 39 |
| `cphb` | 39 |
| `pvp` | 39 |
| `wsn` | 39 |
| `br-sat-mon` | 39 |
| `ipcv` | 39 |
| `wb-mon` | 39 |
| `iso-ip` | 39 |
| `wb-expak` | 39 |
| `secure-vmtp` | 39 |
| `vines` | 39 |
| `vmtp` | 39 |
| `dgp` | 39 |
| `ttp` | 39 |
| `tcf` | 39 |
| `eigrp` | 39 |
| `sprite-rpc` | 39 |
| `larp` | 39 |
| `mtp` | 39 |
| `ax.25` | 39 |
| `ipip` | 39 |
| `aes-sp3-d` | 39 |
| `micp` | 39 |
| `encap` | 39 |
| `etherip` | 39 |
| `pri-enc` | 39 |
| `gmtp` | 39 |
| `ifmp` | 39 |
| `nsfnet-igp` | 39 |
| `stp` | 39 |
| `srp` | 39 |
| `qnx` | 39 |
| `a/n` | 39 |
| `ipcomp` | 39 |
| `compaq-peer` | 39 |
| `scps` | 39 |
| `snp` | 39 |
| `vrrp` | 39 |
| `pgm` | 39 |
| `zero` | 39 |
| `l2tp` | 39 |
| `ddx` | 39 |
| `iatp` | 39 |
| `ipx-n-ip` | 39 |
| `crtp` | 39 |
| `crudp` | 39 |
| `sm` | 39 |
| `uti` | 39 |
| `fire` | 39 |
| `isis` | 39 |
| `ptp` | 39 |
| `smp` | 39 |
| `sps` | 39 |
| `pipe` | 39 |
| `iplt` | 39 |
| `sccopmce` | 39 |
| `fc` | 39 |
| `ib` | 39 |
| `igmp` | 16 |
| `rtp` | 2 |

### Label distribution _(evaluation only)_

| Label | Count |
|-------|-------|
| `0` | 351,150 |
| `1` | 88,894 |

### Attack-category distribution _(evaluation only)_

| Category | Count |
|----------|-------|
| `(null)` | 351,150 |
| `Generic` | 61,878 |
| `Exploits` | 11,439 |
| `Fuzzers` | 5,390 |
| `DoS` | 4,907 |
| `Reconnaissance` | 3,530 |
| `Analysis` | 670 |
| `Backdoor` | 666 |
| `Shellcode` | 371 |
| `Worms` | 43 |

---
