"""What no address of a server given by a person may be."""

from ipaddress import IPv4Address, IPv6Address


def is_unusable(ip: IPv4Address | IPv6Address) -> bool:
    # ::1 is also in a reserved range. Link-local holds the metadata servers of the clouds.
    unusable = ip.is_unspecified or ip.is_link_local or ip.is_multicast or ip.is_reserved
    return unusable and not ip.is_loopback
