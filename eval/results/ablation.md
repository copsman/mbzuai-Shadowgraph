# Design ablations

Hub-node graph stores 19,569 edges (19,217 to hubs, 352 file↔file). Linking every pair of files that share a hub would need 1,531,956 edges (86,615 without generic values): 78× more.

The generic-value filter hides 6,375 edges (32.6%) by default.
